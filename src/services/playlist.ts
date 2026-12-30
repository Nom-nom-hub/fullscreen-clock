/**
 * Design playlists: rotation timing, day-window selection and storage cleanup.
 * Pure functions so timing and boundary rules can be tested with a fixed clock.
 */
import type { DesignPlaylist, PlaylistDayWindow, PlaylistRotationMinutes } from '../schema/types';
import type { MonitorLike } from './monitors';
import { monitorKey } from './monitors';

export const PLAYLISTS_MIGRATION = 'playlists-v1';
/** 1.12.0: display identity, parked displays and the one-time fallback notice. */
export const DISPLAYS_MIGRATION = 'displays-v3';
/** 1.13.0: full backup format, safety copy size cap and saved timers. */
export const BACKUPS_MIGRATION = 'backups-v4';
export const STATE_SCHEMA_VERSION = 4;
export const PLAYLIST_SCHEMA_VERSION = 1;
export const ROTATE_MINUTES: PlaylistRotationMinutes[] = [1, 5, 10, 15, 30, 60];
export const DEFAULT_ROTATE_MINUTES: PlaylistRotationMinutes = 10;

export function isRotationMinutes(v: unknown): v is PlaylistRotationMinutes {
  return typeof v === 'number' && (ROTATE_MINUTES as number[]).includes(v);
}

/** Strict local HH:MM into minutes after midnight, or null when invalid. */
export function parseClockMinutes(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** End boundary: 00:00 means midnight at the end of the day (1440). */
function parseEndMinutes(value: unknown): number | null {
  const n = parseClockMinutes(value);
  if (n === null) return null;
  return n === 0 ? 1440 : n;
}

function formatMinutes(total: number): string {
  const n = ((Math.round(total) % 1440) + 1440) % 1440;
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}

/** Evenly spread default time windows across the day for the given number of designs. */
export function defaultDayWindows(designIds: string[]): PlaylistDayWindow[] {
  const count = Math.max(1, designIds.length);
  return designIds.map((designId, i) => {
    const start = Math.floor((24 * i) / count) * 60;
    const endRaw = Math.floor((24 * (i + 1)) / count) * 60;
    return {
      designId,
      start: formatMinutes(start),
      end: endRaw >= 1440 || endRaw <= start ? '00:00' : formatMinutes(endRaw),
    };
  });
}

function sanitizeWindow(raw: unknown, designId: string): PlaylistDayWindow | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.designId !== designId) return null;
  const start = parseClockMinutes(o.start);
  const end = parseEndMinutes(o.end);
  if (start === null || end === null) return null;
  return { designId, start: formatMinutes(start), end: formatMinutes(end === 1440 ? 0 : end) };
}

/** Clean one playlist read from storage or a backup. Unknown fields fall back to safe defaults. */
export function sanitizePlaylist(raw: unknown): DesignPlaylist | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id.trim() || o.id.length > 120) return null;
  const designIds: string[] = [];
  const seen = new Set<string>();
  for (const id of Array.isArray(o.designIds) ? o.designIds : []) {
    if (typeof id !== 'string' || !id.trim() || id.length > 120) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    designIds.push(id);
    if (designIds.length >= 60) break;
  }
  const shape: DesignPlaylist['shape'] = o.shape === 'day' ? 'day' : 'rotate';
  const rotateMinutes: PlaylistRotationMinutes = isRotationMinutes(o.rotateMinutes)
    ? o.rotateMinutes
    : DEFAULT_ROTATE_MINUTES;
  const rawWindows = Array.isArray(o.dayWindows) ? o.dayWindows : [];
  const defaults = defaultDayWindows(designIds);
  const dayWindows = designIds.map((designId, i) => {
    const rawHit = rawWindows.find((w) => rawHitId(w) === designId);
    return sanitizeWindow(rawHit, designId) ?? defaults[i];
  });
  const nowIso = new Date(0).toISOString();
  const resumeDesignId = typeof o.resumeDesignId === 'string' && designIds.includes(o.resumeDesignId)
    ? o.resumeDesignId
    : null;
  const resumeAt = typeof o.resumeAt === 'number' && Number.isFinite(o.resumeAt) && o.resumeAt > 0 ? o.resumeAt : null;
  const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 60) : 'Playlist';
  return {
    schemaVersion: PLAYLIST_SCHEMA_VERSION,
    id: o.id.trim(),
    name,
    shape,
    designIds,
    rotateMinutes,
    dayWindows,
    resumeDesignId,
    resumeAt,
    createdAt: typeof o.createdAt === 'string' && o.createdAt ? o.createdAt : nowIso,
    updatedAt: typeof o.updatedAt === 'string' && o.updatedAt ? o.updatedAt : nowIso,
  };
}

function rawHitId(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = (raw as Record<string, unknown>).designId;
  return typeof v === 'string' ? v : null;
}

/** Clean a stored playlist list and drop duplicate ids. */
export function sanitizePlaylists(raw: unknown): DesignPlaylist[] {
  if (!Array.isArray(raw)) return [];
  const out: DesignPlaylist[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const p = sanitizePlaylist(item);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
    if (out.length >= 100) break;
  }
  return out;
}

/** Playlist assigned to a display, with the same fallback keys as design assignments. */
export function playlistForMonitor(
  playlists: Record<string, string> | undefined,
  monitor: MonitorLike,
): string | null {
  if (!playlists || typeof playlists !== 'object') return null;
  const hit = playlists[monitorKey(monitor)]
    ?? playlists[String(monitor.id)]
    ?? (monitor.isPrimary ? playlists.primary : undefined);
  return typeof hit === 'string' && hit.trim() ? hit : null;
}

export interface PlaylistSelection {
  designId: string;
  /** Design that will show after the next change, or null for a fixed one-design playlist. */
  nextDesignId: string | null;
  /** Epoch ms of the next change, or null when the playlist stays on one design. */
  nextChangeAt: number | null;
  /** Start (epoch ms) of the slot that holds the selected design. */
  since: number;
  /** Number of design ids in the playlist that no longer exist and are skipped. */
  skipped: number;
}

export function usablePlaylistDesignIds(playlist: DesignPlaylist, exists?: (id: string) => boolean): string[] {
  const seen = new Set<string>();
  const usable: string[] = [];
  for (const id of playlist.designIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (exists && !exists(id)) continue;
    usable.push(id);
  }
  return usable;
}

function skippedCount(playlist: DesignPlaylist, exists?: (id: string) => boolean): number {
  if (!exists) return 0;
  return playlist.designIds.filter((id) => !exists(id)).length;
}

/** Local minutes after midnight for a Date or epoch milliseconds. */
function localMinutes(now: number): number {
  const d = new Date(now);
  return d.getHours() * 60 + d.getMinutes();
}

/** Minute match for one window. Start is inclusive; end is exclusive. */
export function windowMatchesMinute(window: PlaylistDayWindow, minute: number): boolean {
  const start = parseClockMinutes(window.start);
  const end = parseEndMinutes(window.end);
  if (start === null || end === null) return false;
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  // A zero-length window (for example 09:00 to 09:00) covers no time. A full day uses 00:00 to 00:00.
  if (start === end) return false;
  if (end > start && end <= 1440) return m >= start && m < end;
  // The window wraps past midnight (for example 22:00 to 06:00).
  return m >= start || m < end;
}

function daySelection(playlist: DesignPlaylist, now: number, exists?: (id: string) => boolean): PlaylistSelection | null {
  const usable = new Set(usablePlaylistDesignIds(playlist, exists));
  const windows = playlist.dayWindows.filter((w) => usable.has(w.designId));
  if (windows.length === 0) return null;
  const minute = localMinutes(now);
  const hit = windows.find((w) => windowMatchesMinute(w, minute)) ?? windows[0];
  const boundary = nextDayBoundary(windows, now);
  let nextDesignId: string | null = null;
  if (boundary !== null) {
    const nextHit = windows.find((w) => windowMatchesMinute(w, localMinutes(boundary))) ?? windows[0];
    nextDesignId = nextHit.designId;
  }
  return {
    designId: hit.designId,
    nextDesignId: nextDesignId === hit.designId ? null : nextDesignId,
    nextChangeAt: boundary,
    since: now,
    skipped: skippedCount(playlist, exists),
  };
}

/** Earliest window start or end boundary strictly after `now`. */
export function nextDayBoundary(windows: PlaylistDayWindow[], now: number): number | null {
  const d = new Date(now);
  const boundaryMinutes = new Set<number>();
  for (const w of windows) {
    const start = parseClockMinutes(w.start);
    const end = parseEndMinutes(w.end);
    if (start !== null) boundaryMinutes.add(start);
    if (end !== null) boundaryMinutes.add(end >= 1440 ? 0 : end);
  }
  let best: number | null = null;
  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    for (const m of boundaryMinutes) {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, 0, m, 0, 0).getTime();
      if (t > now && (best === null || t < best)) best = t;
    }
  }
  return best;
}

/**
 * Which design the playlist shows at `now`. A deleted design id is skipped without
 * breaking the order. A one-design playlist returns no next change, like a fixed design.
 */
export function selectPlaylistDesign(
  playlist: DesignPlaylist,
  now: number,
  exists?: (id: string) => boolean,
): PlaylistSelection | null {
  const usable = usablePlaylistDesignIds(playlist, exists);
  if (usable.length === 0) return null;
  const skipped = skippedCount(playlist, exists);
  if (playlist.shape === 'day') return daySelection(playlist, now, exists);
  if (usable.length === 1) {
    return { designId: usable[0], nextDesignId: null, nextChangeAt: null, since: now, skipped };
  }
  const period = playlist.rotateMinutes * 60_000;
  const startPos = playlist.resumeDesignId ? usable.indexOf(playlist.resumeDesignId) : -1;
  const pos = startPos >= 0 ? startPos : 0;
  const created = Date.parse(playlist.createdAt);
  const fallbackSince = Number.isFinite(created) && created <= now ? created : now;
  const since = playlist.resumeAt !== null && Number.isFinite(playlist.resumeAt) && playlist.resumeAt <= now
    ? playlist.resumeAt
    : fallbackSince;
  const steps = Math.max(0, Math.floor((now - since) / period));
  const idx = (pos + steps) % usable.length;
  const slotStart = since + steps * period;
  return {
    designId: usable[idx],
    nextDesignId: usable[(idx + 1) % usable.length],
    nextChangeAt: slotStart + period,
    since: slotStart,
    skipped,
  };
}

/** Display label for a playlist shape. */
export function playlistShapeLabel(playlist: Pick<DesignPlaylist, 'shape' | 'rotateMinutes'>): string {
  return playlist.shape === 'day' ? 'Follows the day' : `Rotates every ${playlist.rotateMinutes} min`;
}

/** Remove a playlist assignment from every display. */
export function removePlaylistFromMonitors(
  playlists: Record<string, string>,
  playlistId: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(playlists ?? {})) {
    if (value !== playlistId) out[key] = value;
  }
  return out;
}

/**
 * Timer object owned by one visible clock. Stopping it on close clears the pending
 * timeout so no rotation work runs while no clock is displayed.
 */
export class PlaylistTimer {
  private handle: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  schedule(delayMs: number, fn: () => void): void {
    if (this.stopped) return;
    this.clear();
    const delay = Math.max(10, Math.round(delayMs));
    this.handle = setTimeout(() => {
      this.handle = null;
      if (!this.stopped) fn();
    }, delay);
  }

  stop(): void {
    this.stopped = true;
    this.clear();
  }

  isRunning(): boolean {
    return !this.stopped && this.handle !== null;
  }

  private clear(): void {
    if (this.handle !== null) {
      clearTimeout(this.handle);
      this.handle = null;
    }
  }
}
