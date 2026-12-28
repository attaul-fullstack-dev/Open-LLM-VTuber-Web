/**
 * Periodic WebSocket heartbeat (backend answers {type:'heartbeat'} with
 * {type:'heartbeat-ack'}). Keeps idle connections alive through proxies
 * and mobile NAT timeouts. Pure timer wrapper so start/stop semantics
 * are unit-testable without a socket.
 */

export const WS_HEARTBEAT_INTERVAL_MS = 25000;

export class HeartbeatTimer {
  private timer: ReturnType<typeof setInterval> | null = null;

  private readonly send: () => void;

  private readonly intervalMs: number;

  constructor(
    send: () => void,
    intervalMs: number = WS_HEARTBEAT_INTERVAL_MS,
  ) {
    this.send = send;
    this.intervalMs = intervalMs;
  }

  /** Idempotent: starting twice never creates a second interval. */
  start(): void {
    if (this.timer !== null) return;
    this.timer = setInterval(() => {
      try {
        this.send();
      } catch {
        // A failed heartbeat send is handled by the socket close path;
        // the timer itself must never throw into the interval loop.
      }
    }, this.intervalMs);
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  get running(): boolean {
    return this.timer !== null;
  }
}
