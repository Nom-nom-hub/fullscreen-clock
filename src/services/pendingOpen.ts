/** A queued "Edit in Studio" request from a clock window. */
export interface PendingOpenDesign {
  designId: string;
  /** Monotonic request number from the shell; 0 for a legacy string payload. */
  seq: number;
}

/** Accepts the native `{ designId, seq }` payload and older plain string ids. */
export function normalizeOpenDesignRequest(payload: unknown): PendingOpenDesign | null {
  if (typeof payload === 'string') {
    const id = payload.trim();
    return id ? { designId: id, seq: 0 } : null;
  }
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const rawId = typeof obj.designId === 'string' ? obj.designId : typeof obj.id === 'string' ? obj.id : '';
  const id = rawId.trim();
  if (!id) return null;
  const rawSeq = obj.seq;
  const seq = typeof rawSeq === 'number' && Number.isFinite(rawSeq) && rawSeq > 0 ? Math.floor(rawSeq) : 0;
  return { designId: id, seq };
}

/**
 * Keeps only the newest request. Events and the startup handshake can arrive
 * out of order, so an older sequence number never replaces a newer one.
 */
export class PendingOpenQueue {
  private pending: PendingOpenDesign | null = null;
  private lastSeq = 0;

  accept(request: PendingOpenDesign): boolean {
    if (request.seq > 0) {
      if (request.seq <= this.lastSeq) return false;
      this.lastSeq = request.seq;
    } else if (this.pending) {
      return false;
    }
    this.pending = request;
    return true;
  }

  peek(): PendingOpenDesign | null {
    return this.pending;
  }

  take(): PendingOpenDesign | null {
    const request = this.pending;
    this.pending = null;
    return request;
  }
}

/** Takes the queued request only when its design is available in the store. */
export function takeReadyOpenDesign(
  queue: PendingOpenQueue,
  hasDesign: (id: string) => boolean
): PendingOpenDesign | null {
  const request = queue.peek();
  if (!request || !hasDesign(request.designId)) return null;
  queue.take();
  return request;
}

export interface PendingOpenHandshakeDeps {
  /** Registers the live `open-design` listener. */
  listen: (handler: (payload: unknown) => void) => Promise<() => void>;
  /** Reads and clears the shell's stored request. */
  take: () => Promise<unknown>;
  /** Clears the shell's stored request, optionally only up to `seq`. */
  clear: (seq?: number) => Promise<void>;
  /** Called whenever a newer request is queued (or a queue attempt should run). */
  onQueueChanged: () => void;
  setInterval?: (fn: () => void, ms: number) => () => void;
  addWakeListener?: (fn: () => void) => () => void;
  isCancelled?: () => boolean;
}

export interface PendingOpenHandshake {
  queue: PendingOpenQueue;
  stop: () => void;
}

/**
 * Live listener first, then the startup take, so a request stored during boot
 * is either received live or taken after the listener exists. The shell's
 * pending slot is also checked on an interval and on window focus, so a failed
 * or lost live emission still opens the design.
 */
export async function startPendingOpenHandshake(
  deps: PendingOpenHandshakeDeps
): Promise<PendingOpenHandshake> {
  const queue = new PendingOpenQueue();
  let stopped = false;
  const accept = (payload: unknown, live: boolean) => {
    const request = normalizeOpenDesignRequest(payload);
    if (live) void deps.clear(request ? request.seq : undefined);
    if (!request) return;
    if (queue.accept(request)) deps.onQueueChanged();
  };
  const unlisten = await deps.listen((payload) => {
    if (!stopped) accept(payload, true);
  });
  if (stopped || deps.isCancelled?.()) {
    unlisten();
    return { queue, stop: () => undefined };
  }
  const pull = () => {
    if (stopped) return;
    void deps.take().then((payload) => {
      if (stopped) return;
      const request = normalizeOpenDesignRequest(payload);
      if (request && queue.accept(request)) deps.onQueueChanged();
    });
  };
  // Listener is registered: now consume anything queued during startup.
  pull();
  const stopInterval = deps.setInterval ? deps.setInterval(pull, 1500) : () => undefined;
  const stopWake = deps.addWakeListener ? deps.addWakeListener(pull) : () => undefined;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    unlisten();
    stopInterval();
    stopWake();
  };
  return { queue, stop };
}
