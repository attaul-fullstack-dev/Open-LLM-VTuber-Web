/* eslint-disable no-else-return */
import {
  createContext, useContext, useState, useMemo, useCallback, useEffect, useRef,
} from 'react';
import { Message } from '@/services/websocket-service';
import { HistoryInfo } from './websocket-context';
import {
  PendingEntry,
  capPending,
  clonePendingEntry,
  reconcileHistoryData,
  retireSupersededPending,
  toChatRow,
  type ServerHistoryRow,
} from '@/utils/history-reconcile';
import {
  applyCanonicalFinal,
  bubbleIdForMessage,
  newLocalMessageId,
  resolveAiTarget,
  selectFlushSegments,
  type SegmentText,
} from '@/utils/turn-identity';
import {
  continuationForSnapshot,
  type ContinuationEvent,
  type ContinuationView,
} from '@/utils/history-continuation';

/**
 * Chat history context state interface
 * @interface ChatHistoryState
 */
interface ChatHistoryState {
  messages: Message[]; // Use the unified Message type
  historyList: HistoryInfo[];
  currentHistoryUid: string | null;
  /**
   * Read-only view of the conversation this session continues, when it was
   * handed off from a long one. Its rows belong to the PREVIOUS transcript:
   * they are displayed as context and never written into this session.
   */
  continuation: ContinuationView | null;
  appendHumanMessage: (content: string, requestId?: string) => void;
  appendAIMessage: (
    content: string,
    name?: string,
    avatar?: string,
    requestId?: string,
    msgId?: string,
  ) => void;
  appendOrUpdateToolCallMessage: (toolMessageData: Partial<Message>) => void; // Accept partial data
  setMessages: (messages: Message[]) => void; // Use the unified Message type
  /**
   * History-resync entry point. Merges (never blindly replaces) so an
   * accepted-but-unpersisted local message survives a racing resync.
   */
  applyHistoryData: (
    messages: Message[],
    historyUid?: string | null,
    continuationEvent?: ContinuationEvent | null,
  ) => void;
  /**
   * Turn-lifecycle entry point. Drops superseded pending entries for one
   * history when its next turn actually starts (previous turns there are
   * done or cancelled by construction). Never touches other histories.
   */
  noteChainStart: (historyUid?: string | null) => void;
  /**
   * Canonical-final entry point. Reconciles live bubble(s) of one backend
   * turn to the persisted canonical text (idempotent; split parts of the
   * same turn collapse into one bubble). Never creates bubbles, never
   * replays audio. Returns true when a bubble of the turn was found.
   */
  applyCanonicalFinalToBubble: (
    requestId: string,
    text: string,
    historyUid?: string | null,
    msgId?: string | null,
  ) => boolean;
  /**
   * Gated flush entry point for unplayed queued segment texts (chain-start).
   * Only segments of finalized turns (ai-final received) may still join
   * the live UI — where the finalized guard turns them into verified
   * no-ops. Segments of interrupted/cancelled/unknown turns, or turns
   * whose bubble is gone, are drained and dropped so a chain-start can
   * never invent live text the canonical history lacks. Returns counts.
   */
  appendFlushedSegments: (segments: SegmentText[]) => {
    healed: number;
    dropped: number;
  };
  setHistoryList: (
    value: HistoryInfo[] | ((prev: HistoryInfo[]) => HistoryInfo[])
  ) => void;
  setCurrentHistoryUid: (uid: string | null) => void;
  updateHistoryList: (uid: string, latestMessage: Message | null) => void; // Use the unified Message type
  fullResponse: string;
  setFullResponse: (text: string) => void;
  appendResponse: (text: string) => void;
  clearResponse: () => void;
  setForceNewMessage: (value: boolean) => void;
}

/**
 * Default values and constants
 */
const DEFAULT_HISTORY = {
  messages: [] as Message[],
  historyList: [] as HistoryInfo[],
  currentHistoryUid: null as string | null,
  fullResponse: '',
};

/**
 * Create the chat history context
 */
export const ChatHistoryContext = createContext<ChatHistoryState | null>(null);

/**
 * Chat History Provider Component
 * @param {Object} props - Provider props
 * @param {React.ReactNode} props.children - Child components
 */
export function ChatHistoryProvider({ children }: { children: React.ReactNode }) {
  // State management
  const [messages, setMessages] = useState<Message[]>(DEFAULT_HISTORY.messages);
  const [historyList, setHistoryList] = useState<HistoryInfo[]>(
    DEFAULT_HISTORY.historyList,
  );
  const [currentHistoryUid, setCurrentHistoryUid] = useState<string | null>(
    DEFAULT_HISTORY.currentHistoryUid,
  );
  const [fullResponse, setFullResponse] = useState(DEFAULT_HISTORY.fullResponse);
  const [forceNewMessage, setForceNewMessage] = useState<boolean>(false);
  const [continuation, setContinuation] = useState<ContinuationView | null>(null);
  // Mirror for the same reason as messagesRef: `applyHistoryData` may run
  // twice in one tick and must build on the previous view, not on a stale
  // render.
  const continuationRef = useRef<ContinuationView | null>(null);

  // Accepted-but-unconfirmed local messages. An entry leaves this list only
  // when a server snapshot contains it (multiset match) or when a newer turn
  // on the same history starts (superseded). Bounded; never timers.
  const pendingRef = useRef<PendingEntry[]>([]);
  // Latest accepted send per history (backend request_id). Lets a chain-start
  // retire older turns' leftovers while keeping the current turn's message.
  const lastRequestRef = useRef<Map<string | null, string>>(new Map());
  const historyUidRef = useRef<string | null>(DEFAULT_HISTORY.currentHistoryUid);
  useEffect(() => {
    historyUidRef.current = currentHistoryUid;
  }, [currentHistoryUid]);
  // Read mirror for append decisions. Side effects — ids, pending tracking,
  // flag resets — happen outside the updater, exactly once per call.
  //
  // The mirror is written synchronously by `commitMessages`, the single
  // place allowed to change this state. It must NOT be refreshed from a
  // passive `useEffect`: effects run after every commit, so an unrelated
  // render committing in between two same-tick appends would overwrite the
  // mirror with the older rendered array — the exact stale-read race that
  // silently dropped already-played transcript segments.
  const messagesRef = useRef<Message[]>(DEFAULT_HISTORY.messages);
  /**
   * The one writer for `messages`.
   *
   * State updaters stay pure (a plain value is passed; none of the side
   * effects below ever run inside one), while the mirror is advanced in the
   * same synchronous step so a second append in the same tick computes from
   * the first append's result instead of overwriting it.
   */
  const commitMessages = useCallback((
    next: Message[] | ((prev: Message[]) => Message[]),
  ) => {
    const value = typeof next === 'function'
      ? (next as (prev: Message[]) => Message[])(messagesRef.current)
      : next;
    messagesRef.current = value;
    setMessages(value);
  }, []);
  const idSeqRef = useRef(0);
  // Bubbles already reconciled to their canonical persisted text. A later
  // chunk of the same turn is necessarily a duplicate of part of it, so it
  // is ignored (identity-based, never text comparison). Bounded; ids are
  // unique per bubble and never reused.
  const finalizedRef = useRef<Set<string>>(new Set());
  // Backend turns with a received ai-final, by request_id. The flush gate
  // consults this: only segments of finalized turns may still join the
  // live UI (where the finalized guard turns them into verified no-ops).
  // Bounded like finalizedRef.
  const finalizedTurnsRef = useRef<Set<string>>(new Set());

  /**
   * Provisional id for a bubble the UI creates before the backend answered.
   * It is never a canonical identity (see newLocalMessageId): a bubble that
   * knows its backend msg_id is named `msg:<msg_id>` instead, so a retry and
   * a reload both land on the same row.
   */
  const nextMessageId = useCallback((): string => {
    idSeqRef.current += 1;
    return newLocalMessageId();
  }, []);

  const trackPending = useCallback((entry: PendingEntry): void => {
    // Idempotent by message id: state updaters may run more than once, and
    // a duplicate track must never create a duplicate pending entry.
    const existing = pendingRef.current.find((item) => item.id === entry.id);
    if (!existing) {
      pendingRef.current = capPending([...pendingRef.current, entry]);
    } else {
      // Fill in any display/identity fields the first track lacked, so a
      // resync restore never loses name/avatar/timestamp/type.
      if (existing.name === undefined) existing.name = entry.name;
      if (existing.avatar === undefined) existing.avatar = entry.avatar;
      if (existing.timestamp === undefined) existing.timestamp = entry.timestamp;
      if (existing.type === undefined) existing.type = entry.type;
      if (existing.requestId === undefined) existing.requestId = entry.requestId;
      if (existing.msgId === undefined) existing.msgId = entry.msgId;
    }
  }, []);

  const refreshPendingContent = useCallback((
    id: string,
    content: string,
    msgId?: string,
    meta?: Pick<PendingEntry, 'name' | 'avatar' | 'timestamp' | 'type'>,
  ): void => {
    const entry = pendingRef.current.find((item) => item.id === id);
    if (entry) {
      entry.content = content;
      if (msgId && !entry.msgId) entry.msgId = msgId;
      if (meta) {
        if (meta.name !== undefined) entry.name = meta.name;
        if (meta.avatar !== undefined) entry.avatar = meta.avatar;
        if (meta.timestamp !== undefined) entry.timestamp = meta.timestamp;
        if (meta.type !== undefined) entry.type = meta.type;
      }
    } else {
      // Merging into a snapshot bubble (e.g. stream continuing right after
      // a resync): track it from here so later resyncs stay consistent.
      trackPending({
        uid: historyUidRef.current, id, role: 'ai', content, msgId, ...meta,
      });
    }
  }, [trackPending]);

  /**
   * Append a human message to the chat history
   * @param content - Message content
   * @param requestId - Backend request_id of the accepted send, if any
   */
  const appendHumanMessage = useCallback((content: string, requestId?: string) => {
    const id = nextMessageId();
    const uid = historyUidRef.current;
    if (requestId) {
      lastRequestRef.current.set(uid, requestId);
    }
    const timestamp = new Date().toISOString();
    const newMessage: Message = {
      id,
      content,
      role: 'human',
      type: 'text', // Explicitly set type for human messages
      timestamp,
    };
    trackPending({
      uid, id, role: 'human', content, requestId, type: 'text', timestamp,
    });
    commitMessages([...messagesRef.current, newMessage]);
  }, [nextMessageId, trackPending, commitMessages]);

  /**
   * Append or update an AI message in the chat history
   * @param content - Message content
   * @param requestId - Backend turn request_id when the chunk carries one.
   * A chunk that knows its turn always joins its own turn's bubble, even
   * when a newer turn already forced a new message (fixes stray bubbles
   * from trailing payloads without any timing hacks).
   */
  const appendAIMessage = useCallback((
    content: string,
    name?: string,
    avatar?: string,
    requestId?: string,
    msgId?: string,
  ) => {
    const prevMessages = messagesRef.current;
    const target = resolveAiTarget(prevMessages, {
      requestId: requestId ?? null,
      msgId: msgId ?? null,
      forceNew: forceNewMessage,
    });
    if (target.mode === 'merge') {
      const lastMessage = prevMessages[target.index];
      // Canonically finalized bubbles already hold the persisted full
      // text; a later chunk of the same message is a duplicate by identity.
      if (finalizedRef.current.has(lastMessage.id)) return;
      // Otherwise, merge with the owning AI text message
      const merged = {
        ...lastMessage,
        content: lastMessage.content + content,
        timestamp: new Date().toISOString(),
      };
      if (requestId && !merged.requestId) {
        merged.requestId = requestId;
      }
      if (msgId && !merged.msgId) {
        merged.msgId = msgId;
      }
      refreshPendingContent(lastMessage.id, merged.content, msgId, {
        name: merged.name,
        avatar: merged.avatar,
        timestamp: merged.timestamp,
        type: merged.type,
      });
      const next = [...prevMessages];
      next[target.index] = merged;
      commitMessages(next);
      return;
    }

    // Otherwise, create a new AI text message. A bubble that knows its
    // logical message is keyed on it (`msg:<msg_id>`), exactly like the row
    // a reload renders; without one it gets a provisional local id.
    setForceNewMessage(false); // Reset the flag
    const id = msgId ? bubbleIdForMessage(msgId, '') : nextMessageId();
    const timestamp = new Date().toISOString();
    trackPending({
      uid: historyUidRef.current,
      id,
      role: 'ai',
      content,
      requestId,
      msgId,
      name,
      avatar,
      timestamp,
      type: 'text',
    });
    commitMessages([...prevMessages, {
      id,
      content,
      role: 'ai',
      type: 'text', // Explicitly set type for AI text messages
      timestamp,
      name,
      avatar,
      requestId,
      msgId,
    }]);
  }, [forceNewMessage, setForceNewMessage, nextMessageId, trackPending, refreshPendingContent, commitMessages]);

  /**
   * Append or update a Tool Call message using its tool_id
   * @param toolMessageData - The partial tool call message data from WebSocket
   */
  const appendOrUpdateToolCallMessage = useCallback((toolMessageData: Partial<Message>) => {
    // Ensure required fields for a tool call are present
    if (!toolMessageData.tool_id || !toolMessageData.tool_name || !toolMessageData.status || !toolMessageData.timestamp) {
      console.error('Incomplete tool message data received:', toolMessageData);
      return;
    }

    const prevMessages = messagesRef.current;
    const existingMessageIndex = prevMessages.findIndex(
      (msg) => msg.type === 'tool_call_status' && msg.tool_id === toolMessageData.tool_id!,
    );

    if (existingMessageIndex !== -1) {
      // Update existing tool call message status and content
      const updatedMessages = [...prevMessages];
      const existingMsg = updatedMessages[existingMessageIndex];
      updatedMessages[existingMessageIndex] = {
        ...existingMsg,
        status: toolMessageData.status, // Update status
        name: toolMessageData.name || existingMsg.name,
        content: toolMessageData.content || existingMsg.content, // Update content (result/error or keep input)
        timestamp: toolMessageData.timestamp!, // Update timestamp
      };
      commitMessages(updatedMessages);
    } else {
      // Append new tool call message
      const newToolMessage: Message = {
        id: toolMessageData.tool_id!, // Use tool_id as the main ID for uniqueness
        role: 'ai',
        type: 'tool_call_status',
        name: toolMessageData.name || '',
        tool_id: toolMessageData.tool_id,
        tool_name: toolMessageData.tool_name,
        status: toolMessageData.status,
        content: toolMessageData.content || '', // Initial content (input)
        timestamp: toolMessageData.timestamp!,
        // name/avatar could potentially be added if needed
      };
      commitMessages([...prevMessages, newToolMessage]);
    }
  }, [commitMessages]);

  /**
   * Update the history list with the latest message
   * @param uid - History unique identifier
   * @param latestMessage - Latest message to update with
   */
  const updateHistoryList = useCallback(
    (uid: string, latestMessage: Message | null) => {
      if (!uid) {
        console.error('updateHistoryList: uid is null');
      }
      if (!currentHistoryUid) {
        console.error('updateHistoryList: currentHistoryUid is null');
      }

      setHistoryList((prevList) => prevList.map((history) => {
        if (history.uid === uid) {
          return {
            ...history,
            latest_message: latestMessage
              ? {
                content: latestMessage.content,
                role: latestMessage.role,
                timestamp: latestMessage.timestamp,
              }
              : null,
            timestamp: latestMessage?.timestamp || history.timestamp,
          };
        }
        return history;
      }));
    },
    [currentHistoryUid],
  );

  const appendResponse = useCallback((text: string) => {
    setFullResponse((prev) => prev + (text || ''));
  }, []);

  /**
   * Apply a server transcript WITHOUT dropping accepted local messages.
   * Only pending entries scoped to the target history participate; entries
   * for other histories are retained untouched for their own resync.
   */
  const applyHistoryData = useCallback((
    serverMessages: Message[],
    historyUid?: string | null,
    continuationEvent?: ContinuationEvent | null,
  ) => {
    const target = historyUid ?? historyUidRef.current;
    // The continuation is resolved against the history this tab is actually
    // SHOWING, which is what makes a hand-off adopt the bubbles already on
    // screen instead of re-fetching the same conversation.
    const displayedUid = historyUidRef.current;
    const view = continuationForSnapshot({
      event: continuationEvent ?? null,
      displayedHistoryUid: displayedUid,
      displayedMessages: messagesRef.current,
      previous: continuationRef.current,
    });
    const scoped = pendingRef.current.filter(
      (entry) => entry.uid === target || entry.uid == null,
    );
    const others = pendingRef.current.filter(
      (entry) => !(entry.uid === target || entry.uid == null),
    );
    const { messages: merged, remaining } = reconcileHistoryData(
      (Array.isArray(serverMessages) ? serverMessages : []).map((row, index) =>
        // `toChatRow` maps the backend row (snake_case `msg_id`) to the UI
        // row, deriving the canonical id from the logical-message identity.
        // It is the single place allowed to do that mapping: an inline
        // literal here is what previously dropped `requestId`/`name`/
        // `avatar`/`timestamp` on every resync.
        toChatRow(row as unknown as ServerHistoryRow, index)),
      scoped.map(clonePendingEntry),
    );
    pendingRef.current = capPending([...others, ...remaining]);
    continuationRef.current = view;
    setContinuation(view);
    commitMessages(merged as Message[]);
  }, [commitMessages]);

  /**
   * A turn on one history actually started: older turns there are done or
   * cancelled by construction, so their leftovers stop being pending — but
   * the just-accepted send (latest request_id) is kept until the snapshot
   * confirms it. Other histories are untouched.
   *
   * Pure helper does the work: it can only retire entries that still carry
   * their turn identity, which `applyHistoryData` must therefore preserve.
   */
  const noteChainStart = useCallback((historyUid?: string | null) => {
    const target = historyUid ?? historyUidRef.current;
    pendingRef.current = retireSupersededPending(
      pendingRef.current,
      lastRequestRef.current.get(target),
      target,
    );
  }, []);

  const clearResponse = useCallback(() => {
    setFullResponse(DEFAULT_HISTORY.fullResponse);
  }, []);

  /**
   * Reconcile live bubble(s) of one backend turn to the persisted canonical
   * text. Only applies to the currently open history; split parts of the
   * same turn collapse into the first bubble (identity merge). Pure helper
   * does the work; this callback syncs pending tracking + finalized ids.
   */
  const applyCanonicalFinalToBubble = useCallback((
    requestId: string,
    text: string,
    historyUid?: string | null,
    msgId?: string | null,
  ): boolean => {
    const target = historyUid ?? historyUidRef.current;
    // Scope to the open history when known. When the current history is
    // unknown (null), request_id — unique per backend turn — is already
    // sufficient scoping: messages state only ever holds one history, so a
    // requestId match cannot touch another history.
    const current = historyUidRef.current;
    if (target != null && current != null && target !== current) return false;
    if ((!requestId && !msgId) || typeof text !== 'string' || text.length === 0) {
      return false;
    }
    const result = applyCanonicalFinal(messagesRef.current, requestId, text, msgId);
    if (!result.matched) return false;
    result.finalizedIds.forEach((id) => {
      finalizedRef.current.add(id);
      refreshPendingContent(id, text, msgId ?? undefined);
    });
    if (requestId) finalizedTurnsRef.current.add(requestId);
    if (finalizedRef.current.size > 200) {
      const ids = Array.from(finalizedRef.current);
      finalizedRef.current = new Set(ids.slice(ids.length - 200));
    }
    if (finalizedTurnsRef.current.size > 200) {
      const ids = Array.from(finalizedTurnsRef.current);
      finalizedTurnsRef.current = new Set(ids.slice(ids.length - 200));
    }
    if (result.changed) {
      commitMessages(result.bubbles as Message[]);
    }
    return true;
  }, [refreshPendingContent, commitMessages]);

  const appendFlushedSegments = useCallback((segments: SegmentText[]): {
    healed: number;
    dropped: number;
  } => {
    const { heal } = selectFlushSegments(
      segments,
      finalizedTurnsRef.current,
      messagesRef.current,
    );
    heal.forEach((seg) => {
      if (seg.text) {
        appendAIMessage(
          seg.text,
          seg.name,
          seg.avatar,
          seg.requestId ?? undefined,
          seg.msgId ?? undefined,
        );
      }
    });
    return { healed: heal.length, dropped: segments.length - heal.length };
  }, [appendAIMessage]);

  // Memoized context value
  const contextValue = useMemo(
    () => ({
      messages,
      historyList,
      currentHistoryUid,
      continuation,
      appendHumanMessage,
      appendAIMessage,
      appendOrUpdateToolCallMessage, // Add to context value
      // Expose the single writer, not the raw useState setter: any external
      // caller then also keeps the read mirror in step with the state.
      setMessages: commitMessages,
      applyHistoryData,
      noteChainStart,
      applyCanonicalFinalToBubble,
      appendFlushedSegments,
      setHistoryList,
      setCurrentHistoryUid,
      updateHistoryList,
      fullResponse,
      setFullResponse,
      appendResponse,
      clearResponse,
      setForceNewMessage,
    }),
    [
      messages,
      historyList,
      currentHistoryUid,
      continuation,
      appendHumanMessage,
      appendAIMessage,
      appendOrUpdateToolCallMessage, // Add dependency
      applyHistoryData,
      noteChainStart,
      applyCanonicalFinalToBubble,
      appendFlushedSegments,
      updateHistoryList,
      fullResponse,
      appendResponse,
      clearResponse,
      setForceNewMessage,
    ],
  );

  return (
    <ChatHistoryContext.Provider value={contextValue}>
      {children}
    </ChatHistoryContext.Provider>
  );
}

/**
 * Custom hook to use the chat history context
 * @throws {Error} If used outside of ChatHistoryProvider
 */
export function useChatHistory() {
  const context = useContext(ChatHistoryContext);

  if (!context) {
    throw new Error('useChatHistory must be used within a ChatHistoryProvider');
  }

  return context;
}
