/**
 * Sleep / resume detection. After Windows wakes from sleep, timers and clocks must
 * resync immediately and desktop clock windows must re-check their display geometry.
 * Pure detection helpers + a small watcher with no framework dependency.
 */

const mono = (): number => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

/**
 * True when the wall clock moved much more than the monotonic clock since the last check
 * (a suspend/resume or a system clock jump), or when the monotonic clock went backwards.
 */
export function detectResume(lastWall: number, lastMono: number, nowWall: number, nowMono: number, thresholdMs = 5000): boolean {
  if (![lastWall, lastMono, nowWall, nowMono].every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  const dWall = nowWall - lastWall;
  const dMono = nowMono - lastMono;
  if (dMono < 0) return true;
  return Math.abs(dWall - dMono) > Math.max(0, thresholdMs);
}

/**
 * Watch for resume events: tab becomes visible again, window focus, page show, network back,
 * and a 15 s heartbeat that detects a wall-clock jump. Calls onResume at most once per 2 s.
 * Returns a cleanup function. Does nothing outside a browser.
 */
export function startResumeWatcher(onResume: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => undefined;
  let lastWall = Date.now();
  let lastMono = mono();
  let lastCall = 0;

  const fire = () => {
    const now = Date.now();
    lastWall = now;
    lastMono = mono();
    if (now - lastCall < 2000) return;
    lastCall = now;
    try {
      onResume();
    } catch (e) {
      console.warn('resume handler failed', e);
    }
  };

  const check = () => {
    const w = Date.now();
    const m = mono();
    if (detectResume(lastWall, lastMono, w, m)) {
      fire();
      return;
    }
    if (m >= lastMono) {
      lastWall = w;
      lastMono = m;
    }
  };

  const onVisibility = () => {
    if (document.visibilityState === 'visible') fire();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', fire);
  window.addEventListener('pageshow', fire);
  window.addEventListener('online', fire);
  const iv = window.setInterval(check, 15000);

  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', fire);
    window.removeEventListener('pageshow', fire);
    window.removeEventListener('online', fire);
    window.clearInterval(iv);
  };
}
