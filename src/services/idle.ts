/**
 * Run background work only when the browser is idle and the page is visible.
 * Retries a few times instead of forcing work through a busy main thread.
 * Returns a cancel function.
 */
export function idleWhenFree(
  fn: () => void,
  options: { minIdleMs?: number; maxAttempts?: number } = {}
): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => undefined;
  const minIdleMs = options.minIdleMs ?? 8;
  const maxAttempts = options.maxAttempts ?? 4;
  const connection = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return () => undefined;

  let cancelled = false;
  let attempts = 0;
  let idleId: number | null = null;
  let timer: number | null = null;
  const ric = (window as unknown as {
    requestIdleCallback?: (cb: (deadline: { didTimeout: boolean; timeRemaining: () => number }) => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  }).requestIdleCallback;
  const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;

  const run = () => {
    if (cancelled) return;
    if (document.visibilityState !== 'visible') return;
    fn();
  };

  const schedule = () => {
    if (cancelled) return;
    if (typeof ric !== 'function') {
      timer = window.setTimeout(run, 600);
      return;
    }
    idleId = ric(
      (deadline) => {
        idleId = null;
        if (cancelled) return;
        // A timeout or a busy frame means the machine is not free yet. Try later, not now.
        if (deadline.didTimeout || deadline.timeRemaining() < minIdleMs) {
          attempts += 1;
          if (attempts < maxAttempts) timer = window.setTimeout(schedule, 500 * attempts);
          return;
        }
        run();
      },
      { timeout: 1500 }
    );
  };

  schedule();
  return () => {
    cancelled = true;
    if (idleId !== null && typeof cic === 'function') cic(idleId);
    if (timer !== null) window.clearTimeout(timer);
  };
}
