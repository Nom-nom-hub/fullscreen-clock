import type {
  Design,
  DesignElement,
  DesignVersion,
  InstalledMarketplaceItem,
  ReusableComponent,
  Settings,
  ShortcutMap,
} from '../schema/types';
import { defaultSettings, newId } from '../schema/defaults';
import { sanitizeComponent, validateDesign } from '../schema/validate';
import type { PersistedState } from '../storage/state';
import { applyDesignRemap, dedupeDesigns } from '../services/dedupe';
import { sanitizeMarketplaceData } from '../services/marketplace';
import { inheritDesignHourCycles } from '../clock/hourCycle';
import { sanitizeDayNightMap } from '../services/dayNight';
import { sanitizeAlwaysOnCare } from '../services/alwaysOnCare';
import { BACKUPS_MIGRATION, DISPLAYS_MIGRATION, PLAYLISTS_MIGRATION, STATE_SCHEMA_VERSION, sanitizePlaylist, sanitizePlaylists } from '../services/playlist';
import { sanitizeTimerSnapshot } from '../services/backups';
import { sanitizeKnownDisplays, sanitizeParked } from '../services/displays';
import { sanitizeCollections } from './collectionHelpers';
import type { AppState } from './appStore';

export const HOUR_CYCLE_MIGRATION = 'hour-cycle-inherit-installs';
/** 1.5.0: older custom designs keep a fixed 24h/12h choice that silently blocked the app setting. */
export const HOUR_CYCLE_ALL_MIGRATION = 'hour-cycle-inherit-all-designs';
const HOUR_CYCLE_ELEMENT_TYPES = new Set(['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock']);

/**
 * One-time switch of installed marketplace clocks from a fixed 12h/24h cycle to "inherit".
 * Only the hour-cycle key changes; other edits in those designs stay as they are.
 */
export function migrateInstalledHourCycles(
  designs: Design[],
  installed: InstalledMarketplaceItem[],
  alreadyDone: boolean
): { designs: Design[]; changed: boolean } {
  if (alreadyDone) return { designs, changed: false };
  const installedIds = new Set(installed.flatMap((it) => it.designIds ?? []));
  let changed = false;
  const migrateElements = (elements: DesignElement[]): { elements: DesignElement[]; changed: boolean } => {
    let localChanged = false;
    const next = elements.map((el) => {
      const cfg = el.config as Record<string, unknown>;
      let key: 'hourCycle' | 'mode' | null = null;
      if (HOUR_CYCLE_ELEMENT_TYPES.has(el.type) && (cfg.hourCycle === '12h' || cfg.hourCycle === '24h')) key = 'hourCycle';
      else if (el.type === 'word-clock' && (cfg.mode === '12h' || cfg.mode === '24h')) key = 'mode';
      if (!key) return el;
      localChanged = true;
      return { ...el, config: { ...cfg, [key]: 'inherit' } };
    });
    return { elements: localChanged ? next : elements, changed: localChanged };
  };
  const out = designs.map((design) => {
    if (!installedIds.has(design.id)) return design;
    const base = migrateElements(design.elements);
    const variants = design.variants?.map((variant) => {
      if (!Array.isArray(variant.elements)) return variant;
      const migrated = migrateElements(variant.elements);
      return migrated.changed ? { ...variant, elements: migrated.elements } : variant;
    });
    const variantsChanged = !!variants && variants.some((variant, i) => variant !== design.variants![i]);
    if (!base.changed && !variantsChanged) return design;
    changed = true;
    return { ...design, elements: base.elements, ...(variants ? { variants } : {}) };
  });
  return { designs: changed ? out : designs, changed };
}

/**
 * One-time 1.5.0 switch of every stored non-built-in design (base + variants) from a fixed
 * hour cycle to "inherit". After this migration every clock follows Settings → Time unless
 * the user chooses an explicit format in Studio, which Studio then marks as an own format.
 */
export function migrateAllHourCycles(
  designs: Design[],
  installed: InstalledMarketplaceItem[],
  alreadyDone: boolean
): { designs: Design[]; changed: boolean } {
  if (alreadyDone) return { designs, changed: false };
  // Marketplace installs had their own migration in 1.3.9, so an explicit choice made after
  // that migration (for example 12h on an installed clock) must stay untouched.
  const installedIds = new Set(installed.flatMap((it) => it.designIds ?? []));
  let changed = false;
  const out = designs.map((design) => {
    if (design.origin === 'builtin' || installedIds.has(design.id)) return design;
    const next = inheritDesignHourCycles(design);
    if (next !== design) changed = true;
    return next;
  });
  return { designs: changed ? out : designs, changed };
}

export const cloneDesign = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === null || patch === undefined) return base;
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return patch as T;
  if (typeof patch !== 'object' || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const cur = (base as Record<string, unknown>)[k];
    // Keyed maps (monitor assignments / overrides) must be replaced, not merged, so clearing an entry works.
    if ((k === 'assignments' || k === 'overrides' || k === 'dayNight' || k === 'nightDimming' || k === 'screenOff' || k === 'parked') && v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = { ...(v as Record<string, unknown>) };
    } else if (cur && typeof cur === 'object' && !Array.isArray(cur) && v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = deepMerge(cur, v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export function versionLabel(reason: DesignVersion['reason']): string {
  switch (reason) {
    case 'manual':
      return 'Manual snapshot';
    case 'restore':
      return 'Restored version';
    case 'before-restore':
      return 'Before restore';
    default:
      return 'Saved version';
  }
}

/** Content of a design without fields that change on every save (used to skip no-op versions). */
export function designContent(design: Design): string {
  const copy = cloneDesign(design);
  delete (copy as Partial<Design>).updatedAt;
  return JSON.stringify(copy);
}

export function sanitiseHistory(raw: unknown): DesignVersion[] {
  if (!Array.isArray(raw)) return [];
  const out: DesignVersion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Partial<DesignVersion>;
    if (typeof v.id !== 'string' || typeof v.designId !== 'string' || typeof v.savedAt !== 'string') continue;
    const res = validateDesign(v.design);
    if (!res.ok || !res.design) continue;
    const reason: DesignVersion['reason'] = ['save', 'manual', 'restore', 'before-restore'].includes(v.reason as string)
      ? (v.reason as DesignVersion['reason'])
      : 'manual';
    out.push({
      id: v.id,
      designId: v.designId,
      savedAt: v.savedAt,
      label: typeof v.label === 'string' && v.label.trim() ? v.label.slice(0, 120) : versionLabel(reason),
      reason,
      design: cloneDesign(v.design as Design),
    });
    if (out.length >= 300) break;
  }
  return out;
}

export function sanitiseComponents(raw: unknown): ReusableComponent[] {
  if (!Array.isArray(raw)) return [];
  const out: ReusableComponent[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const source = (item as { source?: unknown }).source === 'plugin' ? 'plugin' : 'user';
    const pluginId = typeof (item as { pluginId?: unknown }).pluginId === 'string' ? String((item as { pluginId?: unknown }).pluginId).slice(0, 80) : undefined;
    const c = sanitizeComponent(item, source, source === 'plugin' ? pluginId : undefined);
    if (!c) continue;
    if (seen.has(c.id)) c.id = newId('cmp');
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

/** Merge stored settings into current defaults and drop invalid values. */
export function buildSettings(raw: unknown): Settings {
  const defaults = defaultSettings();
  const loaded = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Partial<Settings>) : {};
  const settings = deepMerge(defaults, { ...loaded, time: { ...defaults.time, ...loaded.time } });
  // Merge missing shortcut defaults by id (for example the new screensaver hotkey)
  // while keeping every accelerator the user already saved.
  const loadedShortcuts = Array.isArray(settings.shortcuts) ? settings.shortcuts.filter((x) => x && typeof x === 'object') : [];
  const mergedShortcuts: ShortcutMap[] = defaults.shortcuts.map((d) => {
    const hit = loadedShortcuts.find((x) => x?.id === d.id);
    return hit ? { ...d, ...hit, accel: typeof hit.accel === 'string' ? hit.accel : d.accel } : { ...d };
  });
  for (const x of loadedShortcuts) {
    if (typeof x.id === 'string' && !mergedShortcuts.some((m) => m.id === x.id)) mergedShortcuts.push({ ...x, accel: typeof x.accel === 'string' ? x.accel : '' });
  }
  settings.shortcuts = mergedShortcuts;
  if (!['dark', 'light'].includes(settings.theme)) settings.theme = 'dark';
  if (!['auto', 'dark', 'light'].includes(settings.clockTheme)) settings.clockTheme = defaults.clockTheme;
  if (!settings.fullscreen || typeof settings.fullscreen !== 'object') settings.fullscreen = defaults.fullscreen;
  if (!settings.monitors || typeof settings.monitors !== 'object' || Array.isArray(settings.monitors)) settings.monitors = { ...defaults.monitors };
  if (!settings.monitors.assignments || typeof settings.monitors.assignments !== 'object' || Array.isArray(settings.monitors.assignments)) {
    settings.monitors = { ...settings.monitors, assignments: {} };
  }
  if (!settings.monitors.overrides || typeof settings.monitors.overrides !== 'object' || Array.isArray(settings.monitors.overrides)) {
    settings.monitors = { ...settings.monitors, overrides: {} };
  }
  settings.monitors = { ...settings.monitors, dayNight: sanitizeDayNightMap(settings.monitors.dayNight) };
  const rawPlaylists = settings.monitors.playlists;
  const cleanPlaylists: Record<string, string> = {};
  if (rawPlaylists && typeof rawPlaylists === 'object' && !Array.isArray(rawPlaylists)) {
    for (const [k, v] of Object.entries(rawPlaylists as Record<string, unknown>)) {
      if (k && k.length <= 160 && typeof v === 'string' && v.trim()) cleanPlaylists[k] = v.trim().slice(0, 120);
    }
  }
  settings.monitors = { ...settings.monitors, playlists: cleanPlaylists };
  if (typeof settings.monitors.reconcileOnChange !== 'boolean') settings.monitors = { ...settings.monitors, reconcileOnChange: defaults.monitors.reconcileOnChange };
  // 1.12.0 (state schema v3): known display identities, parked defaults and the fallback notice.
  const knownDisplays = sanitizeKnownDisplays(settings.monitors.knownDisplays);
  const parked = sanitizeParked(settings.monitors.parked);
  const rawNotice = settings.monitors.fallbackNotice as unknown;
  const notice = rawNotice && typeof rawNotice === 'object' && !Array.isArray(rawNotice)
    && typeof (rawNotice as { id?: unknown }).id === 'string'
    && typeof (rawNotice as { message?: unknown }).message === 'string'
    ? {
        id: (rawNotice as { id: string }).id.slice(0, 240),
        message: (rawNotice as { message: string }).message.slice(0, 400),
        at: typeof (rawNotice as { at?: unknown }).at === 'string' ? (rawNotice as { at: string }).at : new Date(0).toISOString(),
      }
    : null;
  const fallbackAck = typeof settings.monitors.fallbackAck === 'string' && settings.monitors.fallbackAck ? settings.monitors.fallbackAck.slice(0, 240) : null;
  settings.monitors = { ...settings.monitors, knownDisplays, parked, fallbackNotice: notice, fallbackAck };
  settings.care = sanitizeAlwaysOnCare(settings.care);
  for (const key of ['backups', 'history', 'screensaver', 'accessibility', 'performance'] as const) {
    if (!settings[key] || typeof settings[key] !== 'object' || Array.isArray(settings[key])) {
      (settings as unknown as Record<string, unknown>)[key] = defaults[key];
    } else {
      (settings as unknown as Record<string, unknown>)[key] = { ...defaults[key], ...(settings[key] as object) };
    }
  }
  // 1.13.0 (state schema v4): local safety copies are capped by count and total size.
  const rawBackups = settings.backups as Partial<Settings['backups']>;
  const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
    const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
    return Math.min(max, Math.max(min, n));
  };
  settings.backups = {
    auto: rawBackups.auto !== false,
    intervalMinutes: clamp(rawBackups.intervalMinutes, 1, 1440, defaults.backups.intervalMinutes),
    keep: clamp(rawBackups.keep, 1, 50, defaults.backups.keep),
    maxTotalMB: clamp(rawBackups.maxTotalMB, 1, 500, defaults.backups.maxTotalMB),
  };
  if (!settings.windows || typeof settings.windows !== 'object' || !Array.isArray(settings.windows.saved)) {
    settings.windows = { ...defaults.windows, ...(settings.windows && typeof settings.windows === 'object' ? settings.windows : {}), saved: [] };
  }
  return settings;
}

/** Turn a persisted payload into clean state (built-ins are always reloaded from code). */
export function stateFromPersisted(loaded: PersistedState, builtins: Design[]): Omit<AppState, 'ready' | 'storageName' | 'recoveredFromBackup'> {
  let userDesigns: Design[] = [];
  for (const raw of Array.isArray(loaded.designs) ? loaded.designs : []) {
    const res = validateDesign(raw);
    if (res.ok && res.design && res.design.origin !== 'builtin') {
      res.design.origin = raw.origin === 'imported' ? 'imported' : 'user';
      userDesigns.push(res.design);
    }
  }
  const marketplace = sanitizeMarketplaceData(loaded.marketplace);
  // Drop extra copies of the same design created by older versions re-installing items.
  const deduped = dedupeDesigns(userDesigns, marketplace.installed);
  userDesigns.length = 0;
  userDesigns.push(...deduped.designs);
  let settings = buildSettings(loaded.settings);
  let favorites = (Array.isArray(loaded.favorites) ? loaded.favorites : []).filter((id) => typeof id === 'string');
  let collections = (Array.isArray(loaded.collections) ? loaded.collections : []).filter((c) => c && typeof c.id === 'string' && Array.isArray(c.designIds));
  let history = sanitiseHistory(loaded.history);
  if (deduped.remap.size > 0) {
    const remapped = applyDesignRemap(deduped.remap, { settings, favorites, collections, history, installed: marketplace.installed });
    settings = remapped.settings;
    favorites = remapped.favorites;
    collections = remapped.collections as typeof collections;
    history = remapped.history;
    marketplace.installed = remapped.installed ?? marketplace.installed;
  }
  const migrations = (Array.isArray(loaded.migrations) ? loaded.migrations : []).filter((m): m is string => typeof m === 'string');
  let playlists = sanitizePlaylists(loaded.playlists);
  if (deduped.remap.size > 0) {
    playlists = playlists.map((p) => sanitizePlaylist({
      ...p,
      designIds: p.designIds.map((id) => deduped.remap.get(id) ?? id),
      dayWindows: p.dayWindows.map((w) => ({ ...w, designId: deduped.remap.get(w.designId) ?? w.designId })),
      resumeDesignId: p.resumeDesignId ? (deduped.remap.get(p.resumeDesignId) ?? p.resumeDesignId) : null,
    })).filter((p): p is NonNullable<typeof p> => !!p);
  }
  if (!migrations.includes(PLAYLISTS_MIGRATION)) migrations.push(PLAYLISTS_MIGRATION);
  // 1.12.0 v2 -> v3: the schema version becomes 3 and a save gets the display migration marker.
  // Old slot-keyed assignments stay in place; display reconciliation maps them to identities when displays are known.
  if (!migrations.includes(DISPLAYS_MIGRATION)) migrations.push(DISPLAYS_MIGRATION);
  // 1.13.0 v3 -> v4: full backup format, safety copy size cap and saved timers.
  // Older saves load as schema version 4 and get the backup migration marker.
  if (!migrations.includes(BACKUPS_MIGRATION)) migrations.push(BACKUPS_MIGRATION);
  const hourCycleDone = migrations.includes(HOUR_CYCLE_MIGRATION);
  const migrated = migrateInstalledHourCycles(userDesigns, marketplace.installed, hourCycleDone);
  if (!hourCycleDone) {
    userDesigns = migrated.designs;
    migrations.push(HOUR_CYCLE_MIGRATION);
  }
  const allCycleDone = migrations.includes(HOUR_CYCLE_ALL_MIGRATION);
  const migratedAll = migrateAllHourCycles(userDesigns, marketplace.installed, allCycleDone);
  if (!allCycleDone) {
    userDesigns = migratedAll.designs;
    migrations.push(HOUR_CYCLE_ALL_MIGRATION);
  }
  const ids = new Set([...builtins, ...userDesigns].map((d) => d.id));
  favorites = favorites.filter((id) => ids.has(id));
  collections = sanitizeCollections(collections, ids);
  const alarms = (Array.isArray(loaded.alarms) ? loaded.alarms : []).filter((a) => a && typeof a.id === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time));
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    designs: [...builtins, ...userDesigns],
    playlists,
    settings,
    alarms: alarms.map((a) => ({ ...a, days: Array.isArray(a.days) ? a.days : [] })),
    collections,
    favorites,
    history,
    lastBackupAt: typeof loaded.lastBackupAt === 'number' && Number.isFinite(loaded.lastBackupAt) ? loaded.lastBackupAt : null,
    components: sanitiseComponents(loaded.components),
    marketplace,
    revision: typeof loaded.revision === 'number' && Number.isFinite(loaded.revision) ? loaded.revision : 0,
    migrations,
    timers: sanitizeTimerSnapshot(loaded.timers),
  };
}
