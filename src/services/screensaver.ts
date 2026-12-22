/**
 * Screensaver helpers: when it is due and where the drifting clock box is.
 * Pure functions so the timing and bounce rules can be unit-tested.
 */

/** True when the screensaver is enabled and there was no input for `idleMinutes`. */
export function isScreensaverDue(lastInputAt: number, nowMs: number, idleMinutes: number, enabled: boolean): boolean {
  if (!enabled) return false;
  if (!Number.isFinite(lastInputAt) || !Number.isFinite(nowMs)) return false;
  const minutes = Number.isFinite(idleMinutes) ? Math.max(0.1, idleMinutes) : 10;
  return nowMs - lastInputAt >= minutes * 60_000;
}

const SPEED_X = 40; // px per second
const SPEED_Y = 28;

function bounceDistance(distance: number, max: number): number {
  if (!(max > 0) || !Number.isFinite(distance)) return 0;
  const period = max * 2;
  const m = ((distance % period) + period) % period;
  return m <= max ? m : period - m;
}

/**
 * Top-left position of a box (boxW × boxH) bouncing inside an area (areaW × areaH)
 * after `elapsedMs` milliseconds. Deterministic; stays inside the area.
 */
export function bouncePosition(elapsedMs: number, areaW: number, areaH: number, boxW: number, boxH: number): { x: number; y: number } {
  const maxX = Math.max(0, (Number.isFinite(areaW) ? areaW : 0) - (Number.isFinite(boxW) ? boxW : 0));
  const maxY = Math.max(0, (Number.isFinite(areaH) ? areaH : 0) - (Number.isFinite(boxH) ? boxH : 0));
  if (maxX <= 0 && maxY <= 0) return { x: 0, y: 0 };
  const t = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) / 1000;
  return { x: bounceDistance(t * SPEED_X, maxX), y: bounceDistance(t * SPEED_Y, maxY) };
}
