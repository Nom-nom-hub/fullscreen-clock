/**
 * Self-repair after a restore and merge rules for full backups.
 * Pure functions: a restored setup that points at missing designs, playlists or
 * displays is cleaned up so no screen breaks, and the 1.12 display fallback applies.
 */
import type {
  Alarm,
  Collection,
  DayNightSchedule,
  Design,
  DesignPlaylist,
  DesignVersion,
  Settings,
} from '../schema/types';
import { MAX_LIBRARY_DESIGNS } from '../schema/portable';
import {
  applyDisplayReconcile,
  migrateDisplayKeyedMap,
  reconcileDisplaySetup,
  sanitizeKnownDisplays,
  sanitizeParked,
} from './displays';
import { migrateSavedWindowKeys, type MonitorLike } from './monitors';
import { sanitizeDayNightMap } from './dayNight';
import { sanitizePlaylist } from './playlist';

export interface RepairableState {
  designs: Design[];
  playlists: DesignPlaylist[];
  settings: Settings;
  alarms: Alarm[];
  collections: Collection[];
  favorites: string[];
  history: DesignVersion[];
}

export interface RepairResult<T> {
  state: T;
  /** One plain line when missing pieces were removed, else null. */
  note: string | null;
  removedLinks: number;
  droppedPlaylists: number;
}

function parseTarget(raw: unknown): { kind: 'design' | 'playlist'; id: string } | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  if (v.startsWith('design:') && v.length > 7) return { kind: 'design', id: v.slice(7) };
  if (v.startsWith('playlist:') && v.length > 9) return { kind: 'playlist', id: v.slice(9) };
  return null;
}

/** Plain one-line note for what repair removed. */
export function repairNote(removedLinks: number, droppedPlaylists: number): string | null {
  const parts: string[] = [];
  if (removedLinks > 0) parts.push(`${removedLinks} missing ${removedLinks === 1 ? 'design link' : 'design links'}`);
  if (droppedPlaylists > 0) parts.push(`${droppedPlaylists} empty ${droppedPlaylists === 1 ? 'playlist' : 'playlists'}`);
  if (parts.length === 0) return null;
  return `Removed ${parts.join(' and ')}.`;
}

/**
 * Drop references to missing designs and playlists from a restored state, then apply
 * the 1.12 display rule against the displays connected now: missing displays get
 * their setup parked and the primary display gets the safe default with a notice.
 */
export function repairRestoredState<T extends RepairableState>(
  input: T,
  monitors?: MonitorLike[] | null,
  now = new Date().toISOString(),
): RepairResult<T> {
  const designs = Array.isArray(input.designs) ? input.designs : [];
  const validDesignIds = new Set(designs.map((d) => d.id));
  let settings: Settings = JSON.parse(JSON.stringify(input.settings)) as Settings;
  let removedLinks = 0;
  let droppedPlaylists = 0;

  // Playlists: remove deleted design ids and windows, drop a playlist with nothing left.
  const playlists: DesignPlaylist[] = [];
  for (const p of Array.isArray(input.playlists) ? input.playlists : []) {
    if (!p || typeof p.id !== 'string') continue;
    const designIds = (Array.isArray(p.designIds) ? p.designIds : []).filter((id) => validDesignIds.has(id));
    removedLinks += Math.max(0, (Array.isArray(p.designIds) ? p.designIds.length : 0) - designIds.length);
    if (designIds.length === 0) {
      droppedPlaylists += 1;
      continue;
    }
    const windows = (Array.isArray(p.dayWindows) ? p.dayWindows : [])
      .filter((w) => w && validDesignIds.has(w.designId))
      .map((w) => ({ designId: w.designId, start: w.start, end: w.end }));
    const cleaned = sanitizePlaylist({
      ...p,
      designIds,
      dayWindows: windows,
      resumeDesignId: p.resumeDesignId && designIds.includes(p.resumeDesignId) ? p.resumeDesignId : null,
    });
    if (!cleaned) {
      droppedPlaylists += 1;
      continue;
    }
    playlists.push(cleaned);
  }
  const validPlaylistIds = new Set(playlists.map((p) => p.id));

  // Collections and favourites: drop deleted design ids.
  const collections: Collection[] = (Array.isArray(input.collections) ? input.collections : []).map((c) => {
    const ids = Array.isArray(c.designIds) ? c.designIds : [];
    const kept = ids.filter((id) => validDesignIds.has(id));
    removedLinks += ids.length - kept.length;
    return { ...c, designIds: kept };
  });
  const favoritesRaw = Array.isArray(input.favorites) ? input.favorites : [];
  const favorites = favoritesRaw.filter((id) => validDesignIds.has(id));
  removedLinks += favoritesRaw.length - favorites.length;

  // Version history for designs that are not in the restored library is dropped.
  const history = (Array.isArray(input.history) ? input.history : []).filter((v) => v && validDesignIds.has(v.designId));

  // Default design: fall back to a built-in or the first available design.
  if (settings.defaultDesignId && !validDesignIds.has(settings.defaultDesignId)) {
    settings.defaultDesignId = designs.find((d) => d.origin === 'builtin')?.id ?? designs[0]?.id ?? null;
    removedLinks += 1;
  }

  // Per-display assignments and playlists.
  const assignments: Record<string, string> = {};
  for (const [key, value] of Object.entries(settings.monitors.assignments ?? {})) {
    if (typeof value === 'string' && validDesignIds.has(value)) assignments[key] = value;
    else removedLinks += 1;
  }
  const playlistAssignments: Record<string, string> = {};
  for (const [key, value] of Object.entries(settings.monitors.playlists ?? {})) {
    if (typeof value === 'string' && validPlaylistIds.has(value)) playlistAssignments[key] = value;
    else removedLinks += 1;
  }
  // Day/night schedules: clear a missing day or night design, keep the schedule object.
  const rawDayNight = sanitizeDayNightMap(settings.monitors.dayNight);
  const dayNight: Record<string, DayNightSchedule> = {};
  for (const [key, schedule] of Object.entries(rawDayNight)) {
    let { dayDesignId, nightDesignId } = schedule;
    if (dayDesignId && !validDesignIds.has(dayDesignId)) {
      dayDesignId = null;
      removedLinks += 1;
    }
    if (nightDesignId && !validDesignIds.has(nightDesignId)) {
      nightDesignId = null;
      removedLinks += 1;
    }
    dayNight[key] = { ...schedule, dayDesignId, nightDesignId };
  }
  // Parked display targets.
  const parkedIn = sanitizeParked(settings.monitors.parked);
  const parked: Record<string, string> = {};
  for (const [key, raw] of Object.entries(parkedIn)) {
    const target = parseTarget(raw);
    const valid = target && (target.kind === 'design' ? validDesignIds.has(target.id) : validPlaylistIds.has(target.id));
    if (valid) parked[key] = raw;
    else removedLinks += 1;
  }
  // Saved clock windows.
  const savedWindows = (Array.isArray(settings.windows?.saved) ? settings.windows.saved : []).filter((w) => {
    const ok = !!w && typeof w.designId === 'string' && validDesignIds.has(w.designId);
    if (!ok) removedLinks += 1;
    return ok;
  });

  settings.monitors = {
    ...settings.monitors,
    assignments,
    playlists: playlistAssignments,
    dayNight,
    parked,
    knownDisplays: sanitizeKnownDisplays(settings.monitors.knownDisplays),
  };
  settings.windows = { ...settings.windows, saved: savedWindows };

  // Same display rule as 1.12: park missing displays, restore returns, never leave the primary empty.
  if (monitors && monitors.length > 0) {
    const rec = reconcileDisplaySetup({
      monitors,
      assignments: settings.monitors.assignments,
      playlists: settings.monitors.playlists,
      overrides: settings.monitors.overrides,
      dayNight: settings.monitors.dayNight,
      knownDisplays: settings.monitors.knownDisplays,
      parked: settings.monitors.parked,
      fallbackAck: settings.monitors.fallbackAck,
      fallbackNotice: settings.monitors.fallbackNotice,
      defaultDesignId: settings.defaultDesignId,
      designIds: [...validDesignIds],
      designNames: Object.fromEntries(designs.map((d) => [d.id, d.name])),
      playlistIds: [...validPlaylistIds],
      savedWindows: settings.windows.saved,
      now,
    });
    if (rec.changed) settings = applyDisplayReconcile(settings, rec);
    const nightDimming = migrateDisplayKeyedMap(settings.care.nightDimming, monitors, true);
    const screenOff = migrateDisplayKeyedMap(settings.care.screenOff, monitors, true);
    settings = { ...settings, care: { ...settings.care, nightDimming, screenOff } };
    const migratedWindows = migrateSavedWindowKeys(monitors, settings.windows.saved);
    if (migratedWindows !== settings.windows.saved) settings = { ...settings, windows: { ...settings.windows, saved: migratedWindows } };
  }

  return {
    state: { ...input, playlists, collections, favorites, history, settings },
    note: repairNote(removedLinks, droppedPlaylists),
    removedLinks,
    droppedPlaylists,
  };
}

/**
 * Merge rule: add designs from the backup that are not already in the library
 * (same id or same name). Everything else — settings, alarms, collections,
 * playlists, favourites and history — stays exactly as it is now.
 */
export function mergeRestoredDesigns(
  existing: Design[],
  incoming: Design[],
): { designs: Design[]; added: Design[]; skippedByCapacity: number } {
  const ids = new Set(existing.map((d) => d.id));
  const names = new Set(existing.map((d) => d.name.trim().toLowerCase()));
  let room = Math.max(0, MAX_LIBRARY_DESIGNS - existing.filter((d) => d.origin !== 'builtin').length);
  const added: Design[] = [];
  let skippedByCapacity = 0;
  for (const raw of incoming) {
    if (!raw || raw.origin === 'builtin') continue;
    const id = typeof raw.id === 'string' ? raw.id : '';
    const nameKey = typeof raw.name === 'string' ? raw.name.trim().toLowerCase() : '';
    if (!id || ids.has(id) || (nameKey && names.has(nameKey))) continue;
    if (room <= 0) {
      skippedByCapacity += 1;
      continue;
    }
    const copy = JSON.parse(JSON.stringify(raw)) as Design;
    ids.add(copy.id);
    names.add(copy.name.trim().toLowerCase());
    room -= 1;
    added.push(copy);
  }
  return { designs: [...existing, ...added], added, skippedByCapacity };
}
