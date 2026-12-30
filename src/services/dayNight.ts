/** Automatic day/night design selection. Pure functions so boundary rules can be tested without timers. */
import type { DayNightSchedule, DesignPlaylist, Settings } from '../schema/types';
import { clockWindowMatchesMonitor, designForMonitor, monitorKey, type MonitorLike } from './monitors';
import { playlistForMonitor, selectPlaylistDesign } from './playlist';

export const DEFAULT_DAY_START = '07:00';
export const DEFAULT_NIGHT_START = '19:00';

export function defaultDayNightSchedule(): DayNightSchedule {
  return { enabled: false, dayDesignId: null, nightDesignId: null, dayStart: DEFAULT_DAY_START, nightStart: DEFAULT_NIGHT_START };
}

/** Parse strict local HH:MM into minutes after midnight, or null when invalid. */
export function parseTimeMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Clean one schedule read from storage or an import. Unknown fields fall back to safe defaults. */
export function sanitizeDayNightSchedule(raw: unknown): DayNightSchedule {
  const base = defaultDayNightSchedule();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  return {
    enabled: o.enabled === true,
    dayDesignId: typeof o.dayDesignId === 'string' && o.dayDesignId.trim() ? o.dayDesignId.trim().slice(0, 120) : null,
    nightDesignId: typeof o.nightDesignId === 'string' && o.nightDesignId.trim() ? o.nightDesignId.trim().slice(0, 120) : null,
    dayStart: parseTimeMinutes(o.dayStart) !== null ? String(o.dayStart).trim() : DEFAULT_DAY_START,
    nightStart: parseTimeMinutes(o.nightStart) !== null ? String(o.nightStart).trim() : DEFAULT_NIGHT_START,
  };
}

/** Clean the whole per-display day/night map. */
export function sanitizeDayNightMap(raw: unknown): Record<string, DayNightSchedule> {
  const out: Record<string, DayNightSchedule> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || key.length > 160 || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    out[key] = sanitizeDayNightSchedule(value);
  }
  return out;
}

/**
 * Which half of the day a local time belongs to. Uses whole minutes, so the result is
 * stable for the full minute at each boundary and never flips on seconds or polling.
 * When both switch times are equal the day design stays on.
 */
export function timeOfDayPeriod(nowMinutes: number, dayStart: string, nightStart: string): 'day' | 'night' {
  const day = parseTimeMinutes(dayStart);
  const night = parseTimeMinutes(nightStart);
  if (day === null || night === null) return 'day';
  const minute = ((Math.floor(Number.isFinite(nowMinutes) ? nowMinutes : 0) % 1440) + 1440) % 1440;
  if (day === night) return 'day';
  if (day < night) return minute >= day && minute < night ? 'day' : 'night';
  // The day window wraps past midnight (for example 20:00 to 06:00).
  return minute >= day || minute < night ? 'day' : 'night';
}

/** Milliseconds until the next whole-minute boundary (always between 1 and 60000). */
export function msUntilMinuteBoundary(now: number = Date.now()): number {
  const safe = Number.isFinite(now) ? now : 0;
  const rem = ((safe % 60_000) + 60_000) % 60_000;
  return rem === 0 ? 60_000 : 60_000 - rem;
}

/** Local minutes after midnight for a Date or epoch milliseconds. */
export function localMinutes(now: Date | number): number {
  const d = typeof now === 'number' ? new Date(now) : now;
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * Schedule storage key. One display uses 'primary' so a browser resize or a resolution
 * change does not lose the setting; multiple displays use the stable display identity.
 */
export function dayNightKey(monitor: MonitorLike, totalMonitors: number): string {
  return totalMonitors <= 1 ? 'primary' : monitorKey(monitor);
}

/** Schedule for a display, with fallbacks for legacy keys and the single-display key. */
export function scheduleForMonitor(
  schedules: Record<string, DayNightSchedule> | undefined,
  monitor: MonitorLike,
  totalMonitors: number,
): DayNightSchedule | null {
  if (!schedules || typeof schedules !== 'object') return null;
  const hit = schedules[dayNightKey(monitor, totalMonitors)]
    ?? schedules[monitorKey(monitor)]
    ?? schedules[String(monitor.id)]
    ?? (monitor.isPrimary ? schedules.primary : undefined);
  return hit ? sanitizeDayNightSchedule(hit) : null;
}

export interface EffectiveDesignArgs {
  monitor: MonitorLike;
  totalMonitors: number;
  schedules: Record<string, DayNightSchedule> | undefined;
  assignments: Record<string, string>;
  defaultDesignId: string | null;
  /** Design the caller asked for; used when no schedule is active. */
  requestedDesignId?: string | null;
  now: Date | number;
  designExists?: (id: string) => boolean;
  /** Playlist assignments per display; a playlist takes the place of the design. */
  playlists?: Record<string, string>;
  /** Playlist definitions used to resolve the current playlist design. */
  playlistList?: DesignPlaylist[];
}

/**
 * The design a display should show now. An enabled schedule takes over the display:
 * the chosen period's design wins, then the other period's design (a display with only
 * one design set still works), then the normal assignment/default fallback.
 */
export function effectiveDesignForMonitor(args: EffectiveDesignArgs): string | null {
  const { monitor, totalMonitors, schedules, assignments, defaultDesignId, requestedDesignId, now, designExists, playlists, playlistList } = args;
  const base = requestedDesignId ?? designForMonitor(monitor.id, assignments, defaultDesignId, monitor.key) ?? defaultDesignId ?? null;
  // A playlist on the display takes over: Clock Mode and the screensaver follow its current design.
  const playlistId = playlistForMonitor(playlists, monitor);
  if (playlistId && playlistList) {
    const playlist = playlistList.find((p) => p.id === playlistId);
    if (playlist) {
      const selection = selectPlaylistDesign(playlist, typeof now === 'number' ? now : now.getTime(), designExists);
      if (selection) return selection.designId;
    }
  }
  const schedule = scheduleForMonitor(schedules, monitor, totalMonitors);
  if (!schedule || !schedule.enabled) return base;
  const exists = (id: string | null | undefined): id is string => !!id && (!designExists || designExists(id));
  const period = timeOfDayPeriod(localMinutes(now), schedule.dayStart, schedule.nightStart);
  const main = period === 'day' ? schedule.dayDesignId : schedule.nightDesignId;
  const other = period === 'day' ? schedule.nightDesignId : schedule.dayDesignId;
  if (exists(main)) return main;
  if (exists(other)) return other;
  return designForMonitor(monitor.id, assignments, defaultDesignId, monitor.key) ?? defaultDesignId ?? base;
}

/** The design for a display's next period (used for the Settings preview text). */
export function scheduledDesignForPeriod(schedule: DayNightSchedule, period: 'day' | 'night'): string | null {
  const main = period === 'day' ? schedule.dayDesignId : schedule.nightDesignId;
  const other = period === 'day' ? schedule.nightDesignId : schedule.dayDesignId;
  return main ?? other;
}

export interface ClockWindowLike {
  label: string;
  designId: string | null;
  monitorId: number | null;
  /** Display identity recorded when the window opened. */
  displayKey?: string | null;
  theme: 'auto' | 'dark' | 'light' | null;
  screensaver?: boolean;
  alwaysOnTop?: boolean;
}

export interface ClockWindowScheduleUpdate {
  label: string;
  designId: string;
  monitorId: number | null;
  theme: 'auto' | 'dark' | 'light' | null;
  alwaysOnTop: boolean;
  screensaver: boolean;
}

/**
 * Open clock windows whose design must change for the current day/night period.
 * A window is returned only when its display has an enabled schedule and the effective
 * design differs, so repeated ticks never reopen windows that already match.
 */
export function planClockWindowScheduleUpdates(
  windows: ClockWindowLike[],
  monitors: MonitorLike[],
  settings: Settings,
  now: Date | number,
  designExists?: (id: string) => boolean,
  playlistList: DesignPlaylist[] = [],
): ClockWindowScheduleUpdate[] {
  if (!monitors.length) return [];
  const out: ClockWindowScheduleUpdate[] = [];
  for (const w of windows) {
    const monitor = monitors.find((m) => clockWindowMatchesMonitor(w, m))
      ?? monitors.find((m) => m.isPrimary)
      ?? monitors[0];
    if (!monitor) continue;
    const playlistId = playlistForMonitor(settings.monitors.playlists, monitor);
    const hasPlaylist = !!playlistId && playlistList.some((p) => p.id === playlistId);
    const schedule = scheduleForMonitor(settings.monitors.dayNight, monitor, monitors.length);
    if (!hasPlaylist && (!schedule || !schedule.enabled)) continue;
    const target = effectiveDesignForMonitor({
      monitor,
      totalMonitors: monitors.length,
      schedules: settings.monitors.dayNight,
      assignments: settings.monitors.assignments,
      defaultDesignId: settings.defaultDesignId,
      requestedDesignId: w.designId,
      now,
      designExists,
      playlists: settings.monitors.playlists,
      playlistList,
    });
    if (!target || target === w.designId) continue;
    const ov = settings.monitors.overrides?.[monitorKey(monitor)] ?? settings.monitors.overrides?.[String(monitor.id)];
    out.push({
      label: w.label,
      designId: target,
      monitorId: monitor.id,
      theme: w.theme ?? 'auto',
      alwaysOnTop: w.alwaysOnTop ?? ov?.alwaysOnTop ?? !!w.screensaver,
      screensaver: !!w.screensaver,
    });
  }
  return out;
}

/** Remove references to a deleted design from every schedule. */
export function removeDesignFromSchedules(
  schedules: Record<string, DayNightSchedule>,
  designId: string,
): Record<string, DayNightSchedule> {
  const out: Record<string, DayNightSchedule> = {};
  for (const [key, raw] of Object.entries(schedules ?? {})) {
    const s = sanitizeDayNightSchedule(raw);
    out[key] = {
      ...s,
      dayDesignId: s.dayDesignId === designId ? null : s.dayDesignId,
      nightDesignId: s.nightDesignId === designId ? null : s.nightDesignId,
    };
  }
  return out;
}
