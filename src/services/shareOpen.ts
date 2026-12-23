/** A `.fsc` file path passed by Windows at launch or from a second app instance. */
export interface PendingFscOpen {
  path: string;
  /** Arrival order from the shell; 0 for a legacy plain-path payload. */
  seq: number;
}

/** Accepts `{ path, seq }` and older plain path strings. Rejects empty or non-string paths. */
export function normalizeFscOpenRequest(payload: unknown): PendingFscOpen | null {
  if (typeof payload === 'string') {
    const path = payload.trim();
    return path ? { path, seq: 0 } : null;
  }
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const path = typeof obj.path === 'string' ? obj.path.trim() : '';
  if (!path) return null;
  const rawSeq = obj.seq;
  const seq = typeof rawSeq === 'number' && Number.isFinite(rawSeq) && rawSeq > 0 ? Math.floor(rawSeq) : 0;
  return { path, seq };
}

/** Keeps only the newest request, so an old queued path cannot replace a newer one. */
export class PendingFscQueue {
  private pending: PendingFscOpen | null = null;
  private lastSeq = 0;

  accept(request: PendingFscOpen): boolean {
    if (request.seq > 0) {
      if (request.seq <= this.lastSeq) return false;
      this.lastSeq = request.seq;
    } else if (this.pending) {
      return false;
    }
    this.pending = request;
    return true;
  }

  peek(): PendingFscOpen | null {
    return this.pending;
  }

  take(): PendingFscOpen | null {
    const request = this.pending;
    this.pending = null;
    return request;
  }
}

/** Plain-language check before reading a file chosen by association or drag and drop. */
export function fscFileError(name: string, size: number, maxBytes = 72_000_000): string | null {
  if (!/\.fsc$/i.test(name.trim())) {
    return 'This is not a .fsc share file. Use a Fullscreen Clock .fsc file from the Library → Share button.';
  }
  if (size > maxBytes) return 'This .fsc file is too large (max 72 MB). Ask for a smaller share file.';
  if (size === 0) return 'This .fsc file is empty. Ask for a fresh copy.';
  return null;
}

export interface PendingFscHandshakeDeps {
  queue?: PendingFscQueue;
  listen: (handler: (payload: unknown) => void) => Promise<() => void>;
  take: () => Promise<unknown>;
  clear: (seq?: number) => Promise<void>;
  onQueueChanged: () => void;
  setInterval?: (fn: () => void, ms: number) => () => void;
  addWakeListener?: (fn: () => void) => () => void;
  isCancelled?: () => boolean;
}

export interface PendingFscHandshake {
  queue: PendingFscQueue;
  stop: () => void;
}

/**
 * Same handshake as "open in Studio": live `open-fsc` listener first, then the
 * startup take, with an interval and focus retry. A path received while the
 * window is loading is never lost.
 */
export async function startPendingFscHandshake(deps: PendingFscHandshakeDeps): Promise<PendingFscHandshake> {
  const queue = deps.queue ?? new PendingFscQueue();
  let stopped = false;
  const accept = (payload: unknown, live: boolean) => {
    const request = normalizeFscOpenRequest(payload);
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
      const request = normalizeFscOpenRequest(payload);
      if (request && queue.accept(request)) deps.onQueueChanged();
    }).catch(() => undefined);
  };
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
