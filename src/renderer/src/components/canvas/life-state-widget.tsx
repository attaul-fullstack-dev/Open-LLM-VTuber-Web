import { useCallback, useEffect, useReducer, useRef } from "react";
import { Box, Text, IconButton, HStack } from "@chakra-ui/react";
import { FiRefreshCw, FiMove } from "react-icons/fi";
import { miliTokens } from "@/theme/design-tokens";
import { useLifeState } from "@/context/life-state-context";
import { useWebSocket } from "@/context/websocket-context";
import {
  getUserTimezone,
  formatUserClock,
  userTimeZoneLabel,
} from "@/utils/user-timezone";
import {
  LIFE_STATE_BASE_WIDTH,
  canFetchLifeState,
  clampPositionWithinViewport,
  clampUnscaledPosition,
  dragGeometryStep,
  scaleForHandleDelta,
  scaleForWidth,
  widthForScale,
  type LifeStateLiveGeometry,
} from "@/utils/life-state-preference";

function formatLocalTime(iso: string | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <HStack justify="space-between" gap={3} py="1px">
      <Text
        fontSize="11px"
        color="whiteAlpha.600"
        textTransform="uppercase"
        letterSpacing="wider"
      >
        {label}
      </Text>
      <Text fontSize="12px" color="white" fontWeight="medium" textAlign="right">
        {value}
      </Text>
    </HStack>
  );
}

/** Dedicated bottom-right resize handle (large touch target). */
function ResizeGrip({
  onPointerDown,
}: {
  onPointerDown: (event: React.PointerEvent) => void;
}) {
  return (
    <Box
      data-testid="life-state-resize-handle"
      position="absolute"
      right="2px"
      bottom="2px"
      width="30px"
      height="30px"
      cursor="nwse-resize"
      touchAction="none"
      aria-hidden="true"
      onPointerDown={onPointerDown}
    >
      <Box
        position="absolute"
        right="5px"
        bottom="5px"
        width="14px"
        height="14px"
        borderRight={`2px solid ${miliTokens.color.textMuted}`}
        borderBottom={`2px solid ${miliTokens.color.textMuted}`}
        borderBottomRightRadius="4px"
      />
      <Box
        position="absolute"
        right="10px"
        bottom="10px"
        width="8px"
        height="8px"
        borderRight={`2px solid ${miliTokens.color.borderStrong}`}
        borderBottom={`2px solid ${miliTokens.color.borderStrong}`}
        borderBottomRightRadius="3px"
      />
    </Box>
  );
}

/**
 * Floating read-only observability panel for the authoritative backend
 * World/Life State. Overlay only: it never changes chat layout, avatar,
 * emotion, voice, or World State itself.
 *
 * Gestures (Pointer Events, mouse + touch unified):
 * - press-and-hold ANYWHERE on the panel (except the resize handle) and
 *   slide: the whole panel follows in real time; release persists position.
 * - press-and-hold the bottom-right handle and slide: the whole panel
 *   resizes live within MIN/MAX locks; release persists size.
 * No pinch handling exists by design.
 *
 * Data: fetched on mount / toggle-ON / manual refresh / conversation end
 * through the existing WebSocket (no polling, no scheduler, no LLM calls).
 */
export function LifeStateWidget({
  belowMobileDrawer = false,
}: {
  /** Mobile sidebar drawer open: drop below backdrop (25) / drawer (30). */
  belowMobileDrawer?: boolean;
}) {
  const { enabled, snapshot, position, setPosition, size, setSize } =
    useLifeState();
  const { sendMessage, wsState } = useWebSocket();
  const boxRef = useRef<HTMLDivElement | null>(null);
  // SINGLE live geometry for an in-flight gesture, ALL IN UNSCALED units
  // (style space: 1px style = 1px at zoom 1). CSS zoom scales offsets too,
  // so scaled rect readings must NEVER feed style values. Visual geometry
  // derives from live (visual = style * scale), never the reverse. Null
  // when no gesture is active; render then uses persisted values.
  const liveRef = useRef<LifeStateLiveGeometry | null>(null);
  // Active single-pointer drag (panel move). Only one gesture at a time:
  // a resize in progress suppresses drag and vice versa. Scale + visual
  // height are snapshotted at gesture start and stay constant all drag.
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
    scale: number;
    visualHeight: number;
    originX: number;
    originY: number;
  } | null>(null);
  // Active resize from the bottom-right handle: only the start scale and
  // pointer origin are needed — the scale factor drives everything.
  // Resize keeps the anchor unless growth would push the handle
  // off-screen; then the position is re-clamped (see applyResizeMove).
  const resizeRef = useRef<{
    pointerId: number;
    startX: number;
    startScale: number;
    baseX: number;
    baseY: number;
    originX: number;
    originY: number;
    unscaledHeight: number;
  } | null>(null);
  // Minute clock tick (single pending timeout, Stage-1 style: no interval).
  const [, forceClockTick] = useReducer((x: number) => x + 1, 0);
  // Latest socket state for the refresh guard without re-firing effects.
  const wsStateRef = useRef(wsState);
  wsStateRef.current = wsState;

  const refresh = useCallback(() => {
    // Never send while connecting/reconnecting: sendMessage itself toasts
    // error.websocketNotOpen on failure, which would be a false error here.
    // The reconnect lifecycle (ws OPEN effect) owns the first fetch.
    if (!canFetchLifeState(wsStateRef.current)) return;
    sendMessage({ type: "fetch-world-state", timezone: getUserTimezone() });
  }, [sendMessage]);

  // Fetch authoritative snapshot when the widget becomes visible and the
  // socket is already open. On fresh connects the ws OPEN effect fetches.
  useEffect(() => {
    if (enabled) refresh();
  }, [enabled, refresh]);

  // Keep the CURRENT TIME row fresh on minute boundaries while visible.
  // One pending timeout at a time; cleared when hidden/unmounted.
  useEffect(() => {
    if (!enabled) return;
    let timer: number | null = null;
    const schedule = () => {
      const now = new Date();
      const delay =
        60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50;
      timer = window.setTimeout(() => {
        forceClockTick();
        schedule();
      }, delay);
    };
    schedule();
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [enabled]);

  const applyDragMove = useCallback((clientX: number, clientY: number) => {
    const drag = dragRef.current;
    const node = boxRef.current;
    if (!drag || !node) return;
    // Finger delta converts through the START scale (constant all gesture),
    // so the panel follows 1:1 visually at any zoom. Base/anchor never
    // re-read mid-gesture: start + delta only, no frame-to-frame feedback.
    const raw = dragGeometryStep(
      { x: drag.baseX, y: drag.baseY },
      { x: drag.startX, y: drag.startY },
      { x: clientX, y: clientY },
      drag.scale,
    );
    const next = clampUnscaledPosition(
      raw,
      drag.scale,
      window.innerWidth,
      window.innerHeight,
      drag.visualHeight,
      { x: drag.originX, y: drag.originY },
    );
    node.style.left = `${next.x}px`;
    node.style.top = `${next.y}px`;
    node.style.right = "auto";
    liveRef.current = { x: next.x, y: next.y, scale: drag.scale };
  }, []);

  const finishDrag = useCallback(
    (pointerId: number) => {
      if (!dragRef.current) return;
      if (dragRef.current.pointerId !== pointerId) return;
      dragRef.current = null;
      // Persist from the live geometry (single source), never re-measured.
      // A resize-only live object carries no x/y and persists nothing here.
      const live = liveRef.current;
      liveRef.current = null;
      if (live && live.x !== null && live.y !== null) {
        setPosition({ x: Math.round(live.x), y: Math.round(live.y) });
      }
    },
    [setPosition],
  );

  // Whole-widget scaling: one zoom factor scales width, height, fonts,
  // padding, gaps, icons and radius together, so aspect and layout can
  // never drift apart. Horizontal handle travel drives the scale (vertical
  // travel is intentionally ignored to keep the aspect locked). Applied
  // live via style (no re-render churn). The anchor stays fixed unless
  // growth would push the panel/handle off the viewport edge.
  const applyResizeMove = useCallback((clientX: number) => {
    const resize = resizeRef.current;
    const node = boxRef.current;
    if (!resize || !node) return;
    const next = scaleForHandleDelta(
      resize.startScale,
      clientX - resize.startX,
      window.innerWidth,
    );
    node.style.zoom = String(next);
    // Growing must never push the panel/handle off the right or bottom
    // edge: re-clamp the (previously fixed) anchor at the new scale.
    const clamped = clampPositionWithinViewport(
      { x: resize.baseX, y: resize.baseY },
      next,
      window.innerWidth,
      window.innerHeight,
      resize.unscaledHeight * next,
      { x: resize.originX, y: resize.originY },
    );
    node.style.left = `${clamped.x}px`;
    node.style.top = `${clamped.y}px`;
    node.style.right = "auto";
    liveRef.current = { x: clamped.x, y: clamped.y, scale: next };
  }, []);

  const finishResize = useCallback(
    (pointerId: number) => {
      if (!boxRef.current || !resizeRef.current) return;
      if (resizeRef.current.pointerId !== pointerId) return;
      const node = boxRef.current;
      // offsetHeight is layout (pre-zoom) height; visual height follows zoom.
      // Persist from the live scale (single source), never from a zoomed rect.
      const liveScale = liveRef.current?.scale ?? resizeRef.current.startScale;
      const livePos = liveRef.current;
      resizeRef.current = null;
      liveRef.current = null;
      if (livePos && livePos.x !== null && livePos.y !== null) {
        setPosition({ x: Math.round(livePos.x), y: Math.round(livePos.y) });
      }
      setSize({
        width: widthForScale(liveScale),
        height: Math.max(1, Math.round(node.offsetHeight)),
      });
    },
    [setPosition, setSize],
  );

  // Press-and-hold ANYWHERE on the panel (except the handle, which stops
  // propagation) starts a drag. Exactly one gesture runs at a time. Scale
  // comes from the ELEMENT (visual width / base): the one value that always
  // matches what is on screen, regardless of persist timing.
  const onPanelPointerDown = useCallback(
    (event: React.PointerEvent) => {
      if (resizeRef.current || dragRef.current) return;
      const node = boxRef.current;
      if (!node) return;
      node.setPointerCapture?.(event.pointerId);
      const rect = node.getBoundingClientRect();
      const scale = rect.width / LIFE_STATE_BASE_WIDTH;
      const live = liveRef.current;
      // Base MUST be container-relative (the coordinate space of style.left):
      // rect.left is viewport-relative and includes the offsetParent origin
      // (e.g. a 440px sidebar), so a first drag from the docked position
      // used to teleport the panel by exactly that offset. offsetParent rect
      // minus viewport rect, unscaled, is the true style-space origin.
      const opRect = node.offsetParent instanceof Element
        ? node.offsetParent.getBoundingClientRect()
        : null;
      const originBase = opRect
        ? {
          x: (rect.left - opRect.left) / scale,
          y: (rect.top - opRect.top) / scale,
        }
        : { x: rect.left / scale, y: rect.top / scale };
      const base =
        live && live.x !== null && live.y !== null
          ? { x: live.x, y: live.y }
          : (position ?? originBase);
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        baseX: base.x,
        baseY: base.y,
        scale,
        visualHeight: rect.height,
        originX: opRect?.left ?? 0,
        originY: opRect?.top ?? 0,
      };
    },
    [position],
  );

  // Bottom-right handle only: starts a resize, never a drag. Start scale
  // comes from the ELEMENT (visual / base), never from persisted state,
  // so a resize always continues exactly what is on screen.
  const onHandlePointerDown = useCallback((event: React.PointerEvent) => {
    event.stopPropagation();
    if (dragRef.current || resizeRef.current) return;
    const node = boxRef.current;
    if (!node) return;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    const rect = node.getBoundingClientRect();
    const scale = rect.width / LIFE_STATE_BASE_WIDTH;
    const opRect = node.offsetParent instanceof Element
      ? node.offsetParent.getBoundingClientRect()
      : null;
    const live = liveRef.current;
    const base =
      live && live.x !== null && live.y !== null
        ? { x: live.x, y: live.y }
        : (position ?? {
          x: (rect.left - (opRect?.left ?? 0)) / scale,
          y: (rect.top - (opRect?.top ?? 0)) / scale,
        });
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScale: scale,
      baseX: base.x,
      baseY: base.y,
      originX: opRect?.left ?? 0,
      originY: opRect?.top ?? 0,
      unscaledHeight: node.offsetHeight,
    };
  }, [position]);

  // Single shared move/up path: exactly one gesture (drag XOR resize) can
  // be active, and only its owning pointer drives it.
  const onPanelPointerMove = useCallback(
    (event: React.PointerEvent) => {
      if (
        resizeRef.current &&
        resizeRef.current.pointerId === event.pointerId
      ) {
        applyResizeMove(event.clientX);
        return;
      }
      if (dragRef.current && dragRef.current.pointerId === event.pointerId) {
        applyDragMove(event.clientX, event.clientY);
      }
    },
    [applyDragMove, applyResizeMove],
  );

  const onPanelPointerUp = useCallback(
    (event: React.PointerEvent) => {
      finishResize(event.pointerId);
      finishDrag(event.pointerId);
    },
    [finishResize, finishDrag],
  );

  if (!enabled) return null;

  const energy = typeof snapshot?.energy === "number" ? snapshot.energy : null;
  // Same zone the backend uses for time_context; re-read each render so the
  // clock row always matches the active session timezone.
  const userTz = getUserTimezone();
  const persistedScale = size ? scaleForWidth(size.width) : 1;
  // RENDER single source: the in-flight live geometry wins while a gesture
  // runs, so clock ticks / snapshot updates can never snap the panel back
  // mid-gesture (no jumps, no jitter, no magnet). Otherwise persisted.
  const live = liveRef.current;
  const renderScale = live?.scale ?? persistedScale;
  const renderPos =
    live && live.x !== null && live.y !== null
      ? { x: live.x, y: live.y }
      : position;

  return (
    <Box
      ref={boxRef}
      data-testid="life-state-widget"
      position="absolute"
      // Above the footer controls (z50): the widget is a user-draggable
      // overlay, and anything at or below z50 lets the footer swallow the
      // resize handle (and panel body) whenever the panel sits low on
      // screen. Still far below toasts/modals. Exception: while the
      // mobile sidebar drawer is open it drops to z20, below the drawer
      // backdrop (25) and drawer (30), so it never floats over the menu.
      zIndex={belowMobileDrawer ? 20 : 60}
      width={`${LIFE_STATE_BASE_WIDTH}px`}
      maxWidth="calc(100vw - 16px)"
      overflow="auto"
      bg={miliTokens.color.elevated}
      backdropFilter={miliTokens.blur.card}
      border="1px solid"
      borderColor={miliTokens.color.border}
      borderRadius={miliTokens.radius.md}
      p={2}
      pb={6}
      onPointerDown={onPanelPointerDown}
      onPointerMove={onPanelPointerMove}
      onPointerUp={onPanelPointerUp}
      onPointerCancel={onPanelPointerUp}
      style={{
        // Single visual-size source: zoom scales width, height, fonts,
        // padding, gaps, icons and radius together, preserving aspect.
        // touchAction none (inline style: guaranteed CSS) scopes gesture
        // control to the widget only: press-and-hold drag and handle
        // resize work on touch without the browser stealing the gesture,
        // while scrolling elsewhere is untouched.
        zoom: renderScale,
        touchAction: "none",
        transformOrigin: "top left",
        ...(renderPos
          ? { left: renderPos.x, top: renderPos.y }
          : { right: "12px", top: "64px" }),
      }}
    >
      <HStack
        justify="space-between"
        mb={1}
        cursor="move"
        style={{ touchAction: "none" }}
        userSelect="none"
      >
        <HStack gap={1}>
          <FiMove size={12} color={miliTokens.color.textMuted} />
          <Text
            fontSize="11px"
            fontWeight="bold"
            color="whiteAlpha.800"
            letterSpacing="wider"
          >
            MILI LIFE STATE
          </Text>
        </HStack>
        <IconButton
          aria-label="Refresh life state"
          size="2xs"
          variant="ghost"
          color="whiteAlpha.700"
          onClick={(e) => {
            e.stopPropagation();
            refresh();
          }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <FiRefreshCw size={12} />
        </IconButton>
      </HStack>
      {snapshot?.error ? (
        <Text fontSize="12px" color="orange.300">
          World state unavailable
        </Text>
      ) : !snapshot ? (
        <Text fontSize="12px" color="whiteAlpha.600">
          Waiting for world state…
        </Text>
      ) : (
        <>
          <Row label="Activity" value={snapshot.activity ?? "—"} />
          <Row
            label="Energy"
            value={energy !== null ? `${energy} / 100` : "—"}
          />
          <Row label="Mood" value={snapshot.mood ?? "—"} />
          <Row label="Location" value={snapshot.location ?? "—"} />
          <Row label="Time" value={snapshot.time_context ?? "—"} />
          <Row
            label="Current Time"
            value={`${formatUserClock(new Date(), userTz)} ${userTimeZoneLabel(userTz)}`}
          />
          <Row
            label="Started"
            value={formatLocalTime(snapshot.activity_started_at)}
          />
          <Row
            label="Updated"
            value={formatLocalTime(snapshot.last_update_at)}
          />
        </>
      )}
      <ResizeGrip onPointerDown={onHandlePointerDown} />
    </Box>
  );
}
