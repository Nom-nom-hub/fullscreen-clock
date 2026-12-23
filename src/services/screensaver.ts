/**
 * Screensaver helpers: when it is due, what it shows, and where the drifting clock box is.
 * Pure functions so the timing, mode and bounce rules can be unit-tested.
 */
import type { DesignPlaylist, Settings } from '../schema/types';
import type { MonitorLike } from './monitors';
import { designForMonitor } from './monitors';
import { effectiveDesignForMonitor } from './dayNight';

/** True when the screensaver is enabled and there was no input for `idleMinutes`. */
export function isScreensaverDue(lastInputAt: number, nowMs: number, idleMinutes: number, enabled: boolean): boolean {
  if (!enabled) return false;
  if (!Number.isFinite(lastInputAt) || !Number.isFinite(nowMs)) return false;
  const minutes = Number.isFinite(idleMinutes) ? Math.max(0.1, idleMinutes) : 10;
  return nowMs - lastInputAt >= minutes * 60_000;
}

export type ScreensaverMode = 'fullscreen' | 'clock' | 'blank';

export interface ScreensaverPresentation {
  mode: ScreensaverMode;
  /** A full-screen clock with no HUD and a hidden cursor. */
  fullscreen: boolean;
  /** A floating clock box that drifts to avoid burn-in. */
  drifting: boolean;
  /** Solid black screen. */
  blank: boolean;
}

/** Decide how the overlay paints. An unknown or missing design falls back to the blank screen. */
export function screensaverPresentation(mode: ScreensaverMode | string | undefined, hasDesign: boolean): ScreensaverPresentation {
  const m: ScreensaverMode = mode === 'blank' || mode === 'clock' || mode === 'fullscreen' ? mode : 'fullscreen';
  if (m === 'blank' || !hasDesign) return { mode: m, fullscreen: false, drifting: false, blank: true };
  if (m === 'fullscreen') return { mode: m, fullscreen: true, drifting: false, blank: false };
  return { mode: m, fullscreen: false, drifting: true, blank: false };
}

/**
 * Which design opens on each real display when the fullscreen screensaver starts.
 * Uses the per-monitor assignment, then the default design. Preview/virtual slots are skipped.
 */
export function screensaverMonitorTargets(
  monitors: MonitorLike[],
  assignments: Record<string, string>,
  defaultDesignId: string | null,
): { monitorId: number; designId: string }[] {
  const real = monitors.filter((m) => !m.virtual);
  const list = real.length ? real : monitors;
  const targets: { monitorId: number; designId: string }[] = [];
  for (const m of list) {
    // A valid per-display assignment still works when the default design is missing.
    const designId = designForMonitor(m.id, assignments, defaultDesignId, m.key) ?? defaultDesignId;
    if (designId) targets.push({ monitorId: m.id, designId });
  }
  return targets;
}

/** Apply an active day/night schedule to the per-display screensaver targets. */
export function applyScheduleToScreensaverTargets(
  targets: { monitorId: number; designId: string }[],
  monitors: MonitorLike[],
  settings: Settings,
  now: Date | number,
  designExists?: (id: string) => boolean,
  playlists: DesignPlaylist[] = [],
): { monitorId: number; designId: string }[] {
  if (!monitors.length) return targets;
  return targets.map((t) => {
    const monitor = monitors.find((m) => m.id === t.monitorId) ?? monitors.find((m) => m.isPrimary) ?? monitors[0];
    if (!monitor) return t;
    const designId = effectiveDesignForMonitor({
      monitor,
      totalMonitors: monitors.length,
      schedules: settings.monitors.dayNight,
      assignments: settings.monitors.assignments,
      defaultDesignId: settings.defaultDesignId,
      requestedDesignId: t.designId,
      now,
      designExists,
      playlists: settings.monitors.playlists,
      playlistList: playlists,
    });
    return designId ? { ...t, designId } : t;
  });
}

/** Effective design for a display without a screensaver window list (browser overlay). */
export function scheduledDesignForScreensaver(
  monitors: MonitorLike[],
  settings: Settings,
  now: Date | number,
  designExists?: (id: string) => boolean,
  playlists: DesignPlaylist[] = [],
): string | null {
  const monitor = monitors.find((m) => m.isPrimary) ?? monitors[0];
  if (!monitor) return settings.defaultDesignId;
  return effectiveDesignForMonitor({
    monitor,
    totalMonitors: monitors.length,
    schedules: settings.monitors.dayNight,
    assignments: settings.monitors.assignments,
    defaultDesignId: settings.defaultDesignId,
    // No explicit request: when no schedule is active, the primary display's assignment wins.
    now,
    designExists,
    playlists: settings.monitors.playlists,
    playlistList: playlists,
  });
}

export interface ScreensaverExitTarget {
  addEventListener(type: string, listener: (event: Event) => void, options?: boolean | AddEventListenerOptions): void;
  removeEventListener(type: string, listener: (event: Event) => void, options?: boolean | EventListenerOptions): void;
}

/**
 * Bind unconditional exit-on-input listeners. Any key, mouse movement, click, touch or wheel
 * closes the screensaver; key events are swallowed so the app behind cannot react to them.
 */
export function bindScreensaverExit(target: ScreensaverExitTarget, onExit: () => void): () => void {
  const onKey = (e: Event) => {
    e.preventDefault?.();
    e.stopPropagation?.();
    onExit();
  };
  const onInput = () => onExit();
  target.addEventListener('keydown', onKey, true);
  target.addEventListener('mousemove', onInput, true);
  target.addEventListener('pointermove', onInput, true);
  target.addEventListener('pointerdown', onInput, true);
  target.addEventListener('touchstart', onInput, true);
  target.addEventListener('wheel', onInput, { capture: true, passive: true });
  return () => {
    target.removeEventListener('keydown', onKey, true);
    target.removeEventListener('mousemove', onInput, true);
    target.removeEventListener('pointermove', onInput, true);
    target.removeEventListener('pointerdown', onInput, true);
    target.removeEventListener('touchstart', onInput, true);
    target.removeEventListener('wheel', onInput, true);
  };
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
