/**
 * Display setup reconciliation for displays that come and go.
 * Pure functions: identity matching, parking, redock restore, hot-plug re-placement
 * and the one-time missing-display fallback notice are all testable without Windows.
 */
import type {
  DayNightSchedule,
  DisplayFallbackNotice,
  KnownDisplay,
  MonitorOverride,
  Settings,
} from '../schema/types';
import {
  displayAliases,
  displayIdentity,
  displayLegacyKey,
  matchDisplay,
  placeOnMonitor,
  sanitizeDisplayName,
  type MonitorLike,
  type Placement,
} from './monitors';

export type DisplayTarget = { kind: 'design'; designId: string } | { kind: 'playlist'; playlistId: string };

export interface DisplayClockTarget {
  monitor: MonitorLike;
  monitorId: number;
  displayKey: string;
  designId: string | null;
  playlistId: string | null;
  placement: Placement;
}

export interface DisplayReconcileInput {
  monitors: MonitorLike[];
  assignments?: Record<string, string>;
  playlists?: Record<string, string>;
  overrides?: Record<string, MonitorOverride>;
  dayNight?: Record<string, DayNightSchedule>;
  knownDisplays?: KnownDisplay[];
  parked?: Record<string, string>;
  fallbackAck?: string | null;
  fallbackNotice?: DisplayFallbackNotice | null;
  defaultDesignId?: string | null;
  designIds?: Iterable<string>;
  designNames?: Record<string, string>;
  playlistIds?: Iterable<string>;
  savedWindows?: { monitorKey: string | null }[];
  now?: string;
}

export interface DisplayReconcileResult {
  assignments: Record<string, string>;
  playlists: Record<string, string>;
  overrides: Record<string, MonitorOverride>;
  dayNight: Record<string, DayNightSchedule>;
  knownDisplays: KnownDisplay[];
  parked: Record<string, string>;
  fallbackNotice: DisplayFallbackNotice | null;
  fallbackAck: string | null;
  /** Identity keys connected right now (including preview slots in the browser). */
  connectedKeys: string[];
  /** Saved displays that are not connected now. */
  missingDisplays: KnownDisplay[];
  /** Keys that have a parked design or playlist. */
  parkedKeys: string[];
  /** Keys restored from the parked map in this pass. */
  restoredKeys: string[];
  /** One clock target per real display, non-overlapping and never off-screen. */
  placed: DisplayClockTarget[];
  changed: boolean;
}

function cleanTimeIso(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

/** Sanitize the saved display registry read from storage or a backup. */
export function sanitizeKnownDisplays(raw: unknown): KnownDisplay[] {
  if (!Array.isArray(raw)) return [];
  const out: KnownDisplay[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    const key = typeof o.key === 'string' ? o.key.trim().slice(0, 180) : '';
    if (!key || seen.has(key)) continue;
    const name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 80) : sanitizeDisplayName(key);
    const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
    seen.add(key);
    out.push({
      key,
      name,
      width: Math.max(0, Math.round(num(o.width))),
      height: Math.max(0, Math.round(num(o.height))),
      x: Math.round(num(o.x)),
      y: Math.round(num(o.y)),
      scaleFactor: num(o.scaleFactor, 1) > 0 ? num(o.scaleFactor, 1) : 1,
      lastSeenAt: cleanTimeIso(o.lastSeenAt, new Date(0).toISOString()),
      ...(o.primary === true ? { primary: true } : {}),
    });
    if (out.length >= 32) break;
  }
  return out;
}

/** Sanitize parked display targets: key -> design:<id> | playlist:<id>. */
export function sanitizeParked(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || key.length > 180 || typeof value !== 'string') continue;
    const v = value.trim();
    if (!/^(design|playlist):[^\s]+$/.test(v) || v.length > 140) continue;
    out[key] = v;
    if (Object.keys(out).length >= 64) break;
  }
  return out;
}

/** Parse a display fingerprint into a display record when only the key survived. */
export function displayFromKey(key: string, now = new Date(0).toISOString()): KnownDisplay {
  const m = /^(.*)-(\d+)x(\d+)@(-?\d+),(-?\d+)(?:-\d+)?$/.exec(key);
  if (!m) {
    return { key, name: key.slice(0, 80) || 'Display', width: 0, height: 0, x: 0, y: 0, scaleFactor: 1, lastSeenAt: now };
  }
  return {
    key,
    name: m[1].replace(/_/g, ' ') || 'Display',
    width: Number(m[2]),
    height: Number(m[3]),
    x: Number(m[4]),
    y: Number(m[5]),
    scaleFactor: 1,
    lastSeenAt: now,
  };
}

export function knownDisplayFromMonitor(m: MonitorLike, now: string): KnownDisplay {
  return {
    key: displayIdentity(m),
    name: m.name || sanitizeDisplayName(m.name),
    width: Math.round(m.width),
    height: Math.round(m.height),
    x: Math.round(m.x),
    y: Math.round(m.y),
    scaleFactor: m.scaleFactor > 0 ? m.scaleFactor : 1,
    lastSeenAt: now,
    ...(m.isPrimary ? { primary: true } : {}),
  };
}

/** Connected displays (real first, then preview slots). */
export function connectedIdentities(monitors: MonitorLike[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of monitors) {
    const key = displayIdentity(m);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function realDisplays(monitors: MonitorLike[]): MonitorLike[] {
  const real = monitors.filter((m) => !m.virtual);
  return real.length ? real : monitors;
}

function parseTarget(raw: unknown): DisplayTarget | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  if (v.startsWith('design:') && v.length > 7) return { kind: 'design', designId: v.slice(7) };
  if (v.startsWith('playlist:') && v.length > 9) return { kind: 'playlist', playlistId: v.slice(9) };
  return null;
}

function targetString(t: DisplayTarget): string {
  return t.kind === 'design' ? `design:${t.designId}` : `playlist:${t.playlistId}`;
}

function targetValid(t: DisplayTarget | null, designs: Set<string>, playlists: Set<string> | null): t is DisplayTarget {
  if (!t) return false;
  if (t.kind === 'design') return designs.has(t.designId);
  return playlists ? playlists.has(t.playlistId) : true;
}

/** Resolve a saved display key (exact, legacy name + size, old slot, or 'primary') to a connected identity. */
function connectedKeyFor(savedKey: string, monitors: MonitorLike[], primary: MonitorLike | null): string | null {
  const key = savedKey.trim();
  if (!key) return null;
  if (key === 'primary') return primary ? displayIdentity(primary) : null;
  const match = matchDisplay(monitors, key);
  return match ? displayIdentity(match) : null;
}

function overlaps(a: Placement, b: Placement): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Reconcile the saved display setup with the displays connected now.
 * - Present displays keep their design/playlist under their name + size + position identity.
 * - Displays that are gone have their target parked; it returns when the display reconnects.
 * - If the saved setup points only at missing displays (or at missing saved clock windows),
 *   the primary display gets a safe default and a one-time fallback notice is returned.
 * - `placed` has one non-overlapping target per real display, always inside a display rectangle.
 */
export function reconcileDisplaySetup(input: DisplayReconcileInput): DisplayReconcileResult {
  const monitors = input.monitors ?? [];
  const now = input.now ?? new Date().toISOString();
  const real = realDisplays(monitors);
  const primary = monitors.find((m) => m.isPrimary) ?? monitors[0] ?? null;
  const primaryKey = primary ? displayIdentity(primary) : null;
  const designs = new Set(input.designIds ?? []);
  const playlistSet = input.playlistIds ? new Set(input.playlistIds) : null;
  const savedWindows = input.savedWindows ?? [];

  const connected = new Set(connectedIdentities(monitors));
  const assignmentsIn = input.assignments ?? {};
  const playlistsIn = input.playlists ?? {};
  const parkedIn = sanitizeParked(input.parked);
  const knownIn = sanitizeKnownDisplays(input.knownDisplays);

  // The old maps can contain slot numbers, pre-1.12 name + size keys, or 'primary'.
  const assignments: Record<string, string> = {};
  const playlists: Record<string, string> = {};
  const parked: Record<string, string> = { ...parkedIn };
  const missingWindowKeys = new Set<string>();

  for (const [savedKey, designId] of Object.entries(assignmentsIn)) {
    if (typeof designId !== 'string' || !designs.has(designId)) continue;
    const connectedKey = connectedKeyFor(savedKey, monitors, primary);
    if (connectedKey) {
      if (!(connectedKey in assignments) && !(connectedKey in playlists)) assignments[connectedKey] = designId;
      delete parked[connectedKey];
    } else if (savedKey.trim()) {
      parked[savedKey.trim()] = `design:${designId}`;
    }
  }
  for (const [savedKey, playlistId] of Object.entries(playlistsIn)) {
    if (typeof playlistId !== 'string' || !playlistId.trim()) continue;
    if (playlistSet && !playlistSet.has(playlistId)) continue;
    const connectedKey = connectedKeyFor(savedKey, monitors, primary);
    if (connectedKey) {
      // A playlist takes over its display even when a design assignment collides under another old key.
      if (!(connectedKey in playlists)) {
        if (assignments[connectedKey] !== playlistId) delete assignments[connectedKey];
        playlists[connectedKey] = playlistId;
      }
      delete parked[connectedKey];
    } else if (savedKey.trim()) {
      parked[savedKey.trim()] = `playlist:${playlistId}`;
    }
  }

  // Restore parked targets for displays that came back.
  const restoredKeys: string[] = [];
  for (const [savedKey, rawTarget] of Object.entries(parked)) {
    const connectedKey = connectedKeyFor(savedKey, monitors, primary);
    if (connectedKey) {
      const t = parseTarget(rawTarget);
      if (!targetValid(t, designs, playlistSet) || assignments[connectedKey] || playlists[connectedKey]) {
        delete parked[savedKey];
        continue;
      }
      if (t.kind === 'playlist') playlists[connectedKey] = t.playlistId;
      else assignments[connectedKey] = t.designId;
      delete parked[savedKey];
      restoredKeys.push(connectedKey);
    } else {
      const t = parseTarget(rawTarget);
      if (!targetValid(t, designs, playlistSet)) delete parked[savedKey];
    }
  }

  // A fallback placed on the primary display for an unaccepted missing display is temporary.
  // Once that display returns, remove the fallback assignment so the default design applies again.
  if (primaryKey && restoredKeys.length > 0 && !restoredKeys.includes(primaryKey) && input.fallbackNotice && input.fallbackAck !== input.fallbackNotice.id) {
    const temporaryId = input.fallbackNotice.id.split(':').pop();
    if (temporaryId && temporaryId !== 'none' && assignments[primaryKey] === temporaryId) {
      delete assignments[primaryKey];
    }
  }

  // Warn about saved clock windows whose display is gone.
  for (const w of savedWindows) {
    const key = typeof w?.monitorKey === 'string' ? w.monitorKey.trim() : '';
    if (!key || key === 'primary') continue;
    if (!connectedKeyFor(key, monitors, primary)) missingWindowKeys.add(key);
  }

  const missingKeys = new Set<string>();
  for (const key of Object.keys(parked)) missingKeys.add(key);
  for (const key of missingWindowKeys) missingKeys.add(key);
  const missingSig = [...missingKeys].sort().join('|');

  const parkedKeys: string[] = [];
  const registry = [...knownIn];
  const knownByKey = new Map(registry.map((d) => [d.key, d]));
  for (const m of real) {
    const key = displayIdentity(m);
    const next = knownDisplayFromMonitor(m, now);
    const prev = knownByKey.get(key);
    knownByKey.set(key, prev ? { ...prev, ...next } : next);
  }
  for (const key of Object.keys(parked)) {
    if (!knownByKey.has(key)) knownByKey.set(key, displayFromKey(key, now));
  }
  // A resolution or arrangement change moves one physical display to a new fingerprint.
  // Drop its stale older identity instead of listing it as a second, disconnected display.
  const connectedNames = new Map<string, number>();
  for (const m of real) {
    const name = sanitizeDisplayName(m.name);
    connectedNames.set(name, (connectedNames.get(name) ?? 0) + 1);
  }
  const knownDisplays = Array.from(knownByKey.values()).filter((d) => {
    if (connected.has(d.key)) return true;
    if (d.key in parked) return true;
    const name = sanitizeDisplayName(d.name);
    return !(connectedNames.get(name) === 1);
  });
  for (const key of Object.keys(parked)) parkedKeys.push(key);

  // A saved setup that only points at missing displays would leave the primary empty.
  let fallbackNotice: DisplayFallbackNotice | null = null;
  let fallbackAck = typeof input.fallbackAck === 'string' && input.fallbackAck ? input.fallbackAck : null;
  const existingNotice = input.fallbackNotice && missingKeys.size > 0
    && input.fallbackNotice.id.includes(`:${missingSig}:`)
    && fallbackAck !== input.fallbackNotice.id
    ? input.fallbackNotice
    : null;
  let fallbackUsed = false;
  if (primary && primaryKey) {
    const primaryHasTarget = !!assignments[primaryKey] || !!playlists[primaryKey];
    const missingMatters = missingKeys.size > 0 && (!primaryHasTarget || missingWindowKeys.size > 0);
    if (missingMatters) {
      const fallbackDesignId = input.defaultDesignId && designs.has(input.defaultDesignId)
        ? input.defaultDesignId
        : (input.designIds ? Array.from(designs)[0] : undefined) ?? null;
      if (!primaryHasTarget && fallbackDesignId) {
        assignments[primaryKey] = fallbackDesignId;
        fallbackUsed = true;
      }
      const primaryName = primary.name || 'the primary display';
      const fallbackName = fallbackDesignId ? input.designNames?.[fallbackDesignId] : undefined;
      const message = fallbackUsed
        ? `A saved display is not connected. Showing ${fallbackName ? `“${fallbackName}”` : 'the default design'} on “${primaryName}”.`
        : `A saved display for a clock window is not connected. Showing the remaining displays on “${primaryName}”.`;
      const id = `display-fallback:${[...missingKeys].sort().join('|')}:${primaryKey}:${fallbackDesignId ?? 'none'}`;
      if (fallbackAck !== id) {
        fallbackNotice = { id, message, at: now };
      }
    } else if (existingNotice) {
      // The fallback design now sits on the primary display. Keep the one-line notice
      // (and its Keep this action) until the saved display returns or the user keeps it.
      fallbackNotice = existingNotice;
    }
  }

  // Migrate per-display overrides and day/night schedules to the new identities as well.
  const migrateKeyed = <T,>(raw: Record<string, T> | undefined): Record<string, T> => {
    const out: Record<string, T> = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [savedKey, value] of Object.entries(raw)) {
      const connectedKey = savedKey === 'primary' && monitors.length > 1 ? null : connectedKeyFor(savedKey, monitors, primary);
      const target = connectedKey ?? savedKey;
      if (!(target in out)) out[target] = value;
    }
    return out;
  };
  const overrides = migrateKeyed(input.overrides);
  const dayNight = migrateKeyed(input.dayNight);

  const placed: DisplayClockTarget[] = [];
  const ordered = [...real].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  for (const m of ordered) {
    const key = displayIdentity(m);
    const placement = placeOnMonitor(m);
    if (!(placement.width > 0) || !(placement.height > 0)) continue;
    // Mirrored outputs share one rectangle: one clock covers both and they cannot overlap.
    if (placed.some((p) => p.placement.monitorId !== placement.monitorId && overlaps(p.placement, placement))) continue;
    const playlistId = playlists[key] && (!playlistSet || playlistSet.has(playlists[key])) ? playlists[key] : null;
    const assignedDesign = assignments[key] && designs.has(assignments[key]) ? assignments[key] : null;
    const fallbackDesign = input.defaultDesignId && designs.has(input.defaultDesignId)
      ? input.defaultDesignId
      : (input.designIds ? Array.from(designs)[0] : null) ?? null;
    placed.push({
      monitor: m,
      monitorId: m.id,
      displayKey: key,
      designId: playlistId ? null : (assignedDesign ?? fallbackDesign),
      playlistId,
      placement,
    });
  }

  const missingDisplays = knownDisplays.filter((d) => !connected.has(d.key));

  const changed = JSON.stringify({
    assignments: input.assignments ?? {},
    playlists: input.playlists ?? {},
    overrides: input.overrides ?? {},
    dayNight: input.dayNight ?? {},
    knownDisplays: input.knownDisplays ?? [],
    parked: parkedIn,
    fallbackNotice: input.fallbackNotice ?? null,
    fallbackAck: input.fallbackAck ?? null,
  }) !== JSON.stringify({
    assignments, playlists, overrides, dayNight, knownDisplays, parked, fallbackNotice, fallbackAck,
  });

  return {
    assignments,
    playlists,
    overrides,
    dayNight,
    knownDisplays,
    parked,
    fallbackNotice,
    fallbackAck,
    connectedKeys: Array.from(connected),
    missingDisplays,
    parkedKeys,
    restoredKeys,
    placed,
    changed,
  };
}

/** Apply the reconciled result to a Settings.monitors object. */
export function applyDisplayReconcile(settings: Settings, result: DisplayReconcileResult): Settings {
  return {
    ...settings,
    monitors: {
      ...settings.monitors,
      assignments: result.assignments,
      playlists: result.playlists,
      overrides: result.overrides,
      dayNight: result.dayNight,
      knownDisplays: result.knownDisplays,
      parked: result.parked,
      fallbackNotice: result.fallbackNotice,
      fallbackAck: result.fallbackAck,
    },
  };
}

/** "Keep this": accept the fallback on the primary display and forget the missing display setup. */
export function keepFallbackSetup(monitors: MonitorLike[], monitorSettings: Settings['monitors']): Settings['monitors'] {
  const connected = new Set(connectedIdentities(monitors));
  const knownDisplays = sanitizeKnownDisplays(monitorSettings.knownDisplays).filter((d) => connected.has(d.key));
  return {
    ...monitorSettings,
    knownDisplays,
    parked: {},
    fallbackNotice: null,
    fallbackAck: monitorSettings.fallbackNotice?.id ?? monitorSettings.fallbackAck ?? null,
  };
}

/** Forget one saved (not connected) display and any parked target for it. */
export function forgetMissingDisplay(monitorSettings: Settings['monitors'], key: string): Settings['monitors'] {
  const knownDisplays = sanitizeKnownDisplays(monitorSettings.knownDisplays).filter((d) => d.key !== key);
  const parked = { ...sanitizeParked(monitorSettings.parked) };
  delete parked[key];
  const drop = <T,>(map: Record<string, T> | undefined): Record<string, T> => {
    const out: Record<string, T> = { ...(map ?? {}) };
    delete out[key];
    return out;
  };
  return {
    ...monitorSettings,
    knownDisplays,
    parked,
    assignments: drop(monitorSettings.assignments),
    playlists: drop(monitorSettings.playlists),
    overrides: drop(monitorSettings.overrides),
    dayNight: drop(monitorSettings.dayNight),
  };
}

/**
 * Migrate old keyed display maps (care schedules, day/night, overrides) to the new
 * name + size + position identity for connected displays. Missing display keys are kept.
 */
export function migrateDisplayKeyedMap<T>(raw: Record<string, T> | undefined, monitors: MonitorLike[], singleDisplayPrimary = false): Record<string, T> {
  const out: Record<string, T> = {};
  if (!raw || typeof raw !== 'object') return out;
  const primary = monitors.find((m) => m.isPrimary) ?? monitors[0] ?? null;
  for (const [savedKey, value] of Object.entries(raw)) {
    if (savedKey === 'primary' && (singleDisplayPrimary || monitors.length <= 1)) {
      if ('primary' in out) continue;
      out.primary = value;
      continue;
    }
    const match = matchDisplay(monitors, savedKey);
    const target = match ? displayIdentity(match) : savedKey;
    if (!(target in out)) out[target] = value;
  }
  void primary;
  return out;
}

export { displayAliases, displayLegacyKey };
