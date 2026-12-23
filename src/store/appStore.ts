import { useSyncExternalStore } from 'react';
import type {
  Alarm,
  BackupMeta,
  BackupReason,
  Collection,
  Design,
  DesignElement,
  DesignVersion,
  InstalledMarketplaceItem,
  MarketplaceData,
  MarketplaceKind,
  MarketplaceSource,
  ReusableComponent,
  Settings,
  ShortcutMap,
} from '../schema/types';
import { SCHEMA_VERSION } from '../schema/types';
import { createAlarm, createDesign, defaultSettings, newId } from '../schema/defaults';
import { sanitizeCollection, sanitizeComponent, validateDesign } from '../schema/validate';
import { MAX_LIBRARY_DESIGNS, libraryCapacityError } from '../schema/portable';
import { activeAdapter, type PersistedState } from '../storage/state';
import { threeWayMerge } from '../services/stateMerge';
import { BUILTIN_PRESETS } from '../presets';
import { applyDesignRemap, baseNameKey, dedupeDesigns, designFingerprint } from '../services/dedupe';
import { clearPreviews } from '../marketplace/previews';
import { toast } from '../services/notify';
import { isPersistedStateShaped, shouldAutoBackup } from '../services/backups';
import {
  emptyMarketplaceData,
  fetchCatalog,
  fetchPackage,
  isItemInstalled,
  normalizeSourceUrl,
  sanitizeMarketplaceData,
  sourceIdForUrl,
} from '../services/marketplace';
import { OFFICIAL_CATALOG_URL } from '../services/marketplace';
import { setRuntimeComponents } from '../clock/componentRegistry';
import { registerPluginShaders } from '../clock/shaderRegistry';
import { inheritDesignHourCycles } from '../clock/hourCycle';
import { removeDesignFromSchedules, sanitizeDayNightMap } from '../services/dayNight';

export interface AppState {
  ready: boolean;
  designs: Design[]; // built-ins first, then user designs
  settings: Settings;
  alarms: Alarm[];
  collections: Collection[];
  favorites: string[];
  storageName: string;
  /** Design version history, newest first (persisted with the state). */
  history: DesignVersion[];
  /** Timestamp (ms) of the newest backup, or null when no backup was taken yet. */
  lastBackupAt: number | null;
  /** True when init() could not read the saved state and loaded the newest backup instead. */
  recoveredFromBackup: boolean;
  /** User and plugin reusable components. */
  components: ReusableComponent[];
  /** Marketplace sources, installed items, plugin shaders and cached catalogs. */
  marketplace: MarketplaceData;
  /** Revision of the saved snapshot this state was loaded from. */
  revision: number;
  /** One-time state migrations that have already run. */
  migrations: string[];
}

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

const cloneDesign = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === null || patch === undefined) return base;
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return patch as T;
  if (typeof patch !== 'object' || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const cur = (base as Record<string, unknown>)[k];
    // Keyed maps (monitor assignments / overrides) must be replaced, not merged, so clearing an entry works.
    if ((k === 'assignments' || k === 'overrides' || k === 'dayNight') && v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = { ...(v as Record<string, unknown>) };
    } else if (cur && typeof cur === 'object' && !Array.isArray(cur) && v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = deepMerge(cur, v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

/** Clean collections loaded from disk: valid ids/names, no duplicate collections or members, only existing designs. */
function sanitizeCollections(raw: unknown, validDesignIds: Set<string>): Collection[] {
  const out: Collection[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const item of Array.isArray(raw) ? raw : []) {
    const c = sanitizeCollection(item);
    if (!c || ids.has(c.id)) continue;
    const baseName = c.name.trim().slice(0, 60) || 'Collection';
    let cleanName = baseName;
    let suffix = 2;
    while (names.has(cleanName.toLowerCase())) cleanName = `${baseName.slice(0, 55)} ${suffix++}`;
    names.add(cleanName.toLowerCase());
    ids.add(c.id);
    out.push({
      ...c,
      name: cleanName,
      designIds: [...new Set(c.designIds)].filter((id) => validDesignIds.has(id)),
    });
  }
  return out;
}

/** Names of designs and the final member list for a whole-library collection change. */
function collectionAfterBulk(
  collections: Collection[],
  targetId: string,
  designIds: string[],
  mode: 'add' | 'move',
): { collections: Collection[]; changed: number } {
  const selected = [...new Set(designIds)];
  let changed = 0;
  const next = collections.map((c) => {
    if (c.id === targetId) {
      const add = selected.filter((id) => !c.designIds.includes(id));
      changed = Math.max(changed, add.length);
      return add.length ? { ...c, designIds: [...c.designIds, ...add] } : c;
    }
    if (mode !== 'move') return c;
    const keep = c.designIds.filter((id) => !selected.includes(id));
    if (keep.length === c.designIds.length) return c;
    changed = Math.max(changed, c.designIds.length - keep.length);
    return { ...c, designIds: keep };
  });
  return { collections: next, changed };
}

function uniqueName(name: string, existing: Design[], ignoreId?: string): string {
  const names = new Set(existing.filter((d) => d.id !== ignoreId).map((d) => d.name.toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${name} ${i}`;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
  return `${name} ${Date.now()}`;
}

function cloneBuiltins(): Design[] {
  return BUILTIN_PRESETS.map((p) => JSON.parse(JSON.stringify(p)) as Design);
}

function versionLabel(reason: DesignVersion['reason']): string {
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
function designContent(design: Design): string {
  const copy = cloneDesign(design);
  delete (copy as Partial<Design>).updatedAt;
  return JSON.stringify(copy);
}

function sanitiseHistory(raw: unknown): DesignVersion[] {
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

function sanitiseComponents(raw: unknown): ReusableComponent[] {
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

export class AppStore {
  state: AppState = {
    ready: false,
    designs: [],
    settings: defaultSettings(),
    alarms: [],
    collections: [],
    favorites: [],
    storageName: activeAdapter().name,
    history: [],
    lastBackupAt: null,
    recoveredFromBackup: false,
    components: [],
    marketplace: emptyMarketplaceData(),
    revision: 0,
    migrations: [],
  };
  private listeners = new Set<() => void>();
  private saveTimer: number | null = null;
  private dirtySinceBackup = false;
  /** Saves from this window run one at a time so each adopts the previous revision. */
  private saveChain: Promise<unknown> = Promise.resolve();
  /** Snapshot that matches the stored revision, used as the merge base on conflicts. */
  private savedBase: PersistedState | null = null;

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.state;
  private set(patch: Partial<AppState>, persist = true, markDirty = true) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((cb) => cb());
    if (persist) this.schedulePersist(markDirty);
  }

  private schedulePersist(markDirty = true) {
    if (markDirty) this.dirtySinceBackup = true;
    if (typeof window === 'undefined') return;
    if (this.saveTimer) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.persistNow(), 250);
  }

  /** Put back the in-memory state captured before an all-or-nothing import that failed to save. */
  restoreSnapshot(snapshot: AppState) {
    if (this.saveTimer) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.state = snapshot;
    this.listeners.forEach((cb) => cb());
    this.syncRuntimeRegistries();
  }

  /**
   * Roll back an import that failed to save without dropping edits made by the user while
   * the save was pending. `afterImport` is the state right after the import applied; any
   * later changes in the live state are merged back over the pre-import snapshot.
   */
  rollbackSnapshot(before: AppState, afterImport: AppState) {
    if (this.saveTimer) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    const live = this.state;
    if (JSON.stringify(live) === JSON.stringify(afterImport)) {
      this.state = before;
    } else {
      const merged = threeWayMerge(afterImport, before, live) as Partial<AppState>;
      this.state = {
        ...before,
        ...merged,
        ready: live.ready,
        storageName: live.storageName,
        recoveredFromBackup: live.recoveredFromBackup,
      };
    }
    this.listeners.forEach((cb) => cb());
    this.syncRuntimeRegistries();
  }

  /** Same shape that is written to storage (also used for backups). */
  private buildPersisted(): PersistedState {
    return this.buildPersistedFrom(this.state);
  }

  private buildPersistedFrom(s: AppState): PersistedState {
    return {
      version: 1,
      designs: s.designs.filter((d) => d.origin !== 'builtin'),
      settings: s.settings,
      alarms: s.alarms,
      collections: s.collections,
      favorites: s.favorites,
      history: s.history,
      lastBackupAt: s.lastBackupAt,
      components: s.components,
      marketplace: s.marketplace,
      revision: s.revision,
      migrations: s.migrations,
    };
  }

  /**
   * Persist the current state, serialized with any earlier save from this window.
   * Returns true when the write was accepted (or was a browser save with no
   * revision result). On a stale revision conflict the newer snapshot is loaded
   * and three-way merged with local edits, then saved on the newer revision.
   */
  persistNow(opts: { force?: boolean; mergeOnConflict?: boolean; retried?: boolean } = {}): Promise<boolean> {
    const run = () => this.persistNowUnlocked(opts);
    const result = this.saveChain.then(run, run);
    this.saveChain = result.then(() => undefined, () => undefined);
    return result;
  }

  private async persistNowUnlocked(opts: { force?: boolean; mergeOnConflict?: boolean; retried?: boolean } = {}): Promise<boolean> {
    const payload = this.buildPersisted();
    const clonePayload = (p: PersistedState): PersistedState => JSON.parse(JSON.stringify(p)) as PersistedState;
    try {
      const result = await activeAdapter().save(payload, { force: opts.force });
      if (!result || typeof result !== 'object') {
        this.savedBase = clonePayload(payload);
        return true;
      }
      if (result.saved) {
        this.state = { ...this.state, revision: result.revision };
        this.savedBase = { ...clonePayload(payload), revision: result.revision };
        return true;
      }
      // Another window saved a newer snapshot. Reload it instead of overwriting it.
      const loaded = await activeAdapter().load();
      if (!loaded || !isPersistedStateShaped(loaded)) return false;
      const refreshed = this.stateFromPersisted(loaded, cloneBuiltins());
      const remoteRevision = typeof loaded.revision === 'number' && Number.isFinite(loaded.revision) ? loaded.revision : result.revision;
      const remotePersisted = this.buildPersistedFrom({ ...this.state, ...refreshed, revision: remoteRevision });
      if (opts.mergeOnConflict === false) {
        // Caller asked for an all-or-nothing write (backup restore): report failure.
        this.state = { ...this.state, ...refreshed, revision: remoteRevision };
        this.savedBase = remotePersisted;
        this.listeners.forEach((cb) => cb());
        this.syncRuntimeRegistries();
        return false;
      }
      const base = this.savedBase ?? payload;
      const latest = this.buildPersisted();
      const merged = threeWayMerge(base, latest, remotePersisted) as PersistedState;
      const needsSave = JSON.stringify(merged) !== JSON.stringify(remotePersisted);
      const mergedState = this.stateFromPersisted(merged, cloneBuiltins());
      this.state = { ...this.state, ...mergedState, revision: remoteRevision };
      this.listeners.forEach((cb) => cb());
      this.syncRuntimeRegistries();
      if (!needsSave) {
        this.savedBase = remotePersisted;
        toast({ title: 'Reloaded newer saved data', body: 'Another window saved changes. This window now shows the newest data.', tone: 'warn' });
        return true;
      }
      if (opts.retried) {
        this.savedBase = remotePersisted;
        toast({ title: 'Could not save all changes', body: 'Another window kept saving. Your local edits are shown but not saved yet.', tone: 'error' });
        return false;
      }
      const savedAgain = await this.persistNowUnlocked({ retried: true });
      if (savedAgain) toast({ title: 'Merged local changes', body: 'Your edits made during the save were kept with the newer saved data.', tone: 'warn' });
      return savedAgain;
    } catch {
      toast({ title: 'Could not save changes', body: 'Local storage is full or unavailable. Export a backup first.', tone: 'error' });
      return false;
    }
  }

  /** Merge stored settings into current defaults and drop invalid values. */
  private buildSettings(raw: unknown): Settings {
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
    if (typeof settings.monitors.reconcileOnChange !== 'boolean') settings.monitors = { ...settings.monitors, reconcileOnChange: defaults.monitors.reconcileOnChange };
    for (const key of ['backups', 'history', 'screensaver', 'accessibility', 'performance'] as const) {
      if (!settings[key] || typeof settings[key] !== 'object' || Array.isArray(settings[key])) {
        (settings as unknown as Record<string, unknown>)[key] = defaults[key];
      } else {
        (settings as unknown as Record<string, unknown>)[key] = { ...defaults[key], ...(settings[key] as object) };
      }
    }
    if (!settings.windows || typeof settings.windows !== 'object' || !Array.isArray(settings.windows.saved)) {
      settings.windows = { ...defaults.windows, ...(settings.windows && typeof settings.windows === 'object' ? settings.windows : {}), saved: [] };
    }
    return settings;
  }

  /** Turn a persisted payload into clean state (built-ins are always reloaded from code). */
  private stateFromPersisted(loaded: PersistedState, builtins: Design[]): Omit<AppState, 'ready' | 'storageName' | 'recoveredFromBackup'> {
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
    let settings = this.buildSettings(loaded.settings);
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
      designs: [...builtins, ...userDesigns],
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
    };
  }

  private async findRecoverableBackup(): Promise<PersistedState | null> {
    try {
      const adapter = activeAdapter();
      const list = await adapter.listBackups();
      const sorted = [...list].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
      for (const meta of sorted) {
        const candidate = await adapter.readBackup(meta.id);
        if (candidate && isPersistedStateShaped(candidate)) return candidate;
      }
    } catch (e) {
      console.warn('Backup recovery failed', e);
    }
    return null;
  }

  async init() {
    const builtins = cloneBuiltins();
    const adapter = activeAdapter();
    const defaults = defaultSettings();
    let loaded: PersistedState | null = null;
    let loadFailed = false;
    try {
      loaded = await adapter.load();
    } catch (e) {
      console.warn('State load failed', e);
      loadFailed = true;
    }
    if (loaded !== null && !isPersistedStateShaped(loaded)) {
      console.warn('Saved state has an unexpected shape; trying backups.');
      loadFailed = true;
      loaded = null;
    }
    let recovered = false;
    if (!loaded && loadFailed) {
      const backup = await this.findRecoverableBackup();
      if (backup) {
        loaded = backup;
        recovered = true;
      }
    }
    if (!loaded) {
      this.state = {
        ready: true,
        designs: builtins,
        settings: defaults,
        alarms: [],
        collections: [],
        favorites: [],
        storageName: adapter.name,
        history: [],
        lastBackupAt: null,
        recoveredFromBackup: false,
        components: [],
        marketplace: emptyMarketplaceData(),
        revision: 0,
        // A fresh 1.5.0 install has no legacy designs to migrate; explicit formats chosen now stay.
        migrations: [HOUR_CYCLE_MIGRATION, HOUR_CYCLE_ALL_MIGRATION],
      };
      this.savedBase = this.buildPersisted();
      this.listeners.forEach((cb) => cb());
      this.syncRuntimeRegistries();
      return;
    }
    const fromLoaded = this.stateFromPersisted(loaded, builtins);
    const migratedNow =
      !Array.isArray(loaded.migrations) ||
      !loaded.migrations.includes(HOUR_CYCLE_MIGRATION) ||
      !loaded.migrations.includes(HOUR_CYCLE_ALL_MIGRATION);
    if (recovered && fromLoaded.lastBackupAt === null) fromLoaded.lastBackupAt = Date.now();
    this.state = {
      ready: true,
      ...fromLoaded,
      storageName: adapter.name,
      recoveredFromBackup: recovered,
    };
    this.savedBase = this.buildPersisted();
    this.dirtySinceBackup = false;
    this.syncRuntimeRegistries();
    if (recovered) {
      toast({ title: 'Recovered from backup', body: 'The saved state was unreadable. The newest backup was restored.', tone: 'warn' });
    }
    this.listeners.forEach((cb) => cb());
    if (recovered) await this.persistNow({ force: true });
    else if (migratedNow) await this.persistNow();
  }

  /* ----- Backups and recovery ----- */

  /** Write a backup of the current state. Manual backups show a toast; automatic ones are silent. */
  async createBackup(reason: BackupReason = 'manual', opts: { silent?: boolean } = {}): Promise<BackupMeta | null> {
    const adapter = activeAdapter();
    const keep = this.state.settings.backups?.keep ?? 10;
    let meta: BackupMeta | null = null;
    try {
      meta = await adapter.createBackup(this.buildPersisted(), reason, keep);
    } catch (e) {
      console.warn('createBackup failed', e);
    }
    const silent = opts.silent || reason !== 'manual';
    if (meta) {
      this.dirtySinceBackup = false;
      this.set({ lastBackupAt: Date.now() }, true, false);
      if (!silent) toast({ title: 'Backup created', body: `${meta.designs} design${meta.designs === 1 ? '' : 's'} saved.`, tone: 'success' });
    } else if (!silent) {
      toast({ title: 'Backup failed', body: 'Local storage is full or unavailable.', tone: 'error' });
    }
    return meta;
  }

  /** Throws when the backup list cannot be read so Settings can show a real error. */
  async listBackups(): Promise<BackupMeta[]> {
    return await activeAdapter().listBackups();
  }

  /** Called on a timer: takes an automatic backup when the interval has passed and data changed. */
  async autoBackupTick(): Promise<void> {
    const cfg = this.state.settings.backups;
    if (!cfg) return;
    const hasUserData = this.state.designs.some((d) => d.origin !== 'builtin');
    if (!hasUserData && !this.dirtySinceBackup) return;
    if (!shouldAutoBackup(this.state.lastBackupAt, Date.now(), cfg.intervalMinutes, this.dirtySinceBackup, cfg.auto)) return;
    await this.createBackup('auto', { silent: true });
  }

  /** Restore a backup. A safety backup of the current state is taken first. */
  async restoreBackup(id: string, opts: { silent?: boolean } = {}): Promise<boolean> {
    const adapter = activeAdapter();
    const previous = this.state;
    try {
      await this.createBackup('pre-restore', { silent: true });
      const payload = await adapter.readBackup(id);
      if (!payload || !isPersistedStateShaped(payload)) {
        if (!opts.silent) toast({ title: 'Could not restore backup', body: 'The backup file is unreadable.', tone: 'error' });
        return false;
      }
      const builtins = cloneBuiltins();
      const restored = this.stateFromPersisted(payload, builtins);
      const revisionBeforeRestore = this.state.revision;
      // A restored backup replaces the database on purpose: base it on the current revision.
      restored.revision = revisionBeforeRestore;
      if (restored.lastBackupAt === null) restored.lastBackupAt = Date.now();
      this.state = { ...this.state, ...restored, recoveredFromBackup: false };
      this.dirtySinceBackup = false;
      this.listeners.forEach((cb) => cb());
      this.syncRuntimeRegistries();
      const saved = await this.persistNow({ mergeOnConflict: false });
      if (!saved) {
        // On a revision conflict persistNow already loaded the newer saved state; keep it.
        // On a storage failure it did not, so put the pre-restore designs back.
        if (this.state.revision === revisionBeforeRestore) this.restoreSnapshot(previous);
        if (!opts.silent) toast({ title: 'Could not restore backup', body: 'Another window saved newer data. The backup was not written; try again.', tone: 'error' });
        return false;
      }
      if (!opts.silent) toast({ title: 'Backup restored', body: `${restored.designs.length - builtins.length} of your designs restored.`, tone: 'success' });
      return true;
    } catch (e) {
      console.warn('restoreBackup failed', e);
      this.restoreSnapshot(previous);
      if (!opts.silent) toast({ title: 'Could not restore backup', body: 'Try again or export the state first.', tone: 'error' });
      return false;
    }
  }

  /** Throws when a backup cannot be deleted so Settings can show a real error. */
  async deleteBackup(id: string): Promise<void> {
    await activeAdapter().deleteBackup(id);
  }

  /* ----- Design version history ----- */

  private pushVersion(design: Design, reason: DesignVersion['reason'], label?: string, opts: { force?: boolean } = {}): DesignVersion | null {
    const cfg = this.state.settings.history ?? { enabled: true, maxPerDesign: 20 };
    if (!opts.force && !cfg.enabled && reason !== 'manual') return null;
    const maxPerDesign = Math.max(1, Math.floor(Number.isFinite(cfg.maxPerDesign) ? cfg.maxPerDesign : 20));
    const version: DesignVersion = {
      id: newId('ver'),
      designId: design.id,
      savedAt: new Date().toISOString(),
      label: (label ?? '').trim().slice(0, 120) || versionLabel(reason),
      reason,
      design: cloneDesign(design),
    };
    let history = [version, ...this.state.history];
    // Cap versions per design (newest first) and keep a global ceiling.
    const perDesign = new Map<string, number>();
    history = history.filter((v) => {
      const n = (perDesign.get(v.designId) ?? 0) + 1;
      if (n > maxPerDesign) return false;
      perDesign.set(v.designId, n);
      return true;
    });
    history = history.slice(0, 300);
    this.set({ history });
    return version;
  }

  /** Versions of one design, newest first. */
  listVersions(designId: string): DesignVersion[] {
    return this.state.history.filter((v) => v.designId === designId);
  }

  /** Save a manual snapshot of the currently saved design. */
  snapshotDesign(designId: string, label?: string): DesignVersion | null {
    const design = this.getDesign(designId);
    if (!design) return null;
    const version = this.pushVersion(design, 'manual', label, { force: true });
    if (version) toast({ title: 'Version saved', body: design.name, tone: 'success' });
    return version;
  }

  /** Save a manual snapshot of an editor draft (including unsaved changes). */
  snapshotDraft(draft: Design, label?: string): DesignVersion | null {
    const version = this.pushVersion(draft, 'manual', label, { force: true });
    if (version) toast({ title: 'Version saved', body: draft.name, tone: 'success' });
    return version;
  }

  /**
   * Restore a version. For a saved user design the design is replaced in place after
   * recording the current content as a "before restore" version. For a built-in preset
   * or a deleted design, a new user design is created from the snapshot.
   */
  restoreVersion(versionId: string): Design | null {
    const version = this.state.history.find((v) => v.id === versionId);
    if (!version) return null;
    const snapshot = cloneDesign(version.design);
    const existing = this.getDesign(version.designId);
    const now = new Date().toISOString();
    if (existing && existing.origin !== 'builtin') {
      this.pushVersion(existing, 'before-restore', 'Before restore', { force: true });
      const restored: Design = {
        ...snapshot,
        id: existing.id,
        name: existing.name,
        origin: existing.origin === 'imported' ? 'user' : existing.origin,
        presetKey: existing.presetKey,
        createdAt: existing.createdAt,
        updatedAt: now,
      };
      this.replaceDesign(restored);
      toast({ title: 'Version restored', body: restored.name, tone: 'success' });
      return restored;
    }
    const copy: Design = {
      ...snapshot,
      id: newId('design'),
      name: uniqueName(`${snapshot.name || 'Restored Design'} Restored`, this.state.designs),
      origin: 'user',
      presetKey: undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.set({ designs: [...this.state.designs, copy] });
    toast({ title: 'Version restored as a new design', body: copy.name, tone: 'success' });
    return copy;
  }

  deleteVersion(versionId: string): void {
    this.set({ history: this.state.history.filter((v) => v.id !== versionId) });
  }

  clearVersions(designId: string): void {
    this.set({ history: this.state.history.filter((v) => v.designId !== designId) });
  }

  /* ----- Designs ----- */

  getDesign(id: string | null | undefined): Design | undefined {
    return this.state.designs.find((d) => d.id === id);
  }

  private replaceDesign(design: Design) {
    const designs = this.state.designs.map((d) => (d.id === design.id ? design : d));
    this.set({ designs });
  }

  /** False when adding custom designs would pass the honest library limit; shows a plain warning. */
  private atCapacity(incoming = 1): boolean {
    const custom = this.state.designs.filter((d) => d.origin !== 'builtin').length;
    const problem = libraryCapacityError(custom, incoming);
    if (!problem) return false;
    toast({ title: 'Design limit reached', body: problem, tone: 'warn' });
    return true;
  }

  /** Save a draft. Built-ins are never overwritten: saving one creates a new user design. */
  saveDesign(draft: Design, opts: { asNew?: boolean; silent?: boolean } = {}): Design | null {
    const now = new Date().toISOString();
    const existing = this.getDesign(draft.id);
    const mustCreate = opts.asNew || !existing || existing.origin === 'builtin';
    if (mustCreate) {
      if (this.atCapacity(1)) return null;
      const baseName = existing && existing.origin === 'builtin' && !opts.asNew ? `${draft.name} Custom` : draft.name || 'Untitled Design';
      const design: Design = {
        ...JSON.parse(JSON.stringify(draft)),
        id: newId('design'),
        name: uniqueName(baseName.trim() || 'Untitled Design', this.state.designs),
        origin: 'user',
        presetKey: undefined,
        version: SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
      };
      this.set({ designs: [...this.state.designs, design] });
      if (!opts.silent) toast({ title: 'Saved as new design', body: design.name, tone: 'success' });
      return design;
    }
    const design: Design = {
      ...JSON.parse(JSON.stringify(draft)),
      name: uniqueName((draft.name || 'Untitled Design').trim(), this.state.designs, draft.id),
      origin: existing.origin === 'imported' ? 'user' : existing.origin,
      version: SCHEMA_VERSION,
      createdAt: existing.createdAt,
      updatedAt: now,
    };
    // Version history: keep the previous content when the design actually changes.
    if (designContent(existing) !== designContent(design)) {
      this.pushVersion(existing, 'save');
    }
    this.replaceDesign(design);
    if (!opts.silent) toast({ title: 'Design saved', body: design.name, tone: 'success' });
    return design;
  }

  duplicateDesign(id: string): Design | null {
    const src = this.getDesign(id);
    if (!src) return null;
    if (this.atCapacity(1)) return null;
    const now = new Date().toISOString();
    const copy: Design = {
      ...JSON.parse(JSON.stringify(src)),
      id: newId('design'),
      name: uniqueName(`${src.name.replace(/ Copy( \d+)?$/, '')} Copy`, this.state.designs),
      origin: 'user',
      presetKey: undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.set({ designs: [...this.state.designs, copy] });
    return copy;
  }

  deleteDesign(id: string): boolean {
    const d = this.getDesign(id);
    if (!d) return false;
    if (d.origin === 'builtin') {
      toast({ title: 'Built-in presets cannot be deleted', body: 'Duplicate it to make your own editable copy.', tone: 'warn' });
      return false;
    }
    const assignments = { ...this.state.settings.monitors.assignments };
    for (const k of Object.keys(assignments)) if (assignments[k] === id) delete assignments[k];
    this.set({
      designs: this.state.designs.filter((x) => x.id !== id),
      favorites: this.state.favorites.filter((f) => f !== id),
      collections: this.state.collections.map((c) => ({ ...c, designIds: c.designIds.filter((x) => x !== id) })),
      settings: {
        ...this.state.settings,
        monitors: {
          ...this.state.settings.monitors,
          assignments,
          dayNight: removeDesignFromSchedules(this.state.settings.monitors.dayNight, id),
        },
      },
    });
    return true;
  }

  renameDesign(id: string, name: string): boolean {
    const d = this.getDesign(id);
    const clean = name.trim().slice(0, 80);
    if (!d || !clean) return false;
    if (d.origin === 'builtin') {
      toast({ title: 'Built-in presets cannot be renamed', body: 'Duplicate it first to rename your copy.', tone: 'warn' });
      return false;
    }
    this.replaceDesign({ ...d, name: uniqueName(clean, this.state.designs, id), updatedAt: new Date().toISOString() });
    return true;
  }

  toggleFavorite(id: string) {
    const has = this.state.favorites.includes(id);
    this.set({ favorites: has ? this.state.favorites.filter((f) => f !== id) : [...this.state.favorites, id] });
  }

  createBlankDesign(name = 'Untitled Design'): Design | null {
    if (this.atCapacity(1)) return null;
    const d = createDesign(uniqueName(name, this.state.designs));
    this.set({ designs: [...this.state.designs, d] });
    return d;
  }

  /**
   * Import validated designs with an explicit choice per design: replace an existing
   * design in place (same id, so collections, displays and saved windows keep working),
   * keep both (new id and a unique name), or skip. One state update for the whole set.
   */
  importDesignsResolved(designs: Design[], resolutions: { choice: 'replace' | 'keep' | 'skip'; existingId?: string; expectedUpdatedAt?: string }[]): {
    added: Design[];
    replaced: Design[];
    skipped: number;
    ids: (string | null)[];
  } {
    const existing = this.state.designs;
    const working = [...existing];
    const added: Design[] = [];
    const replaced: Design[] = [];
    const ids: (string | null)[] = [];
    let skipped = 0;
    const now = new Date().toISOString();
    // One design can never be replaced twice in the same batch; a later Replace becomes a Keep both copy.
    const replacedIds = new Set<string>();
    for (let i = 0; i < designs.length; i++) {
      const raw = designs[i];
      const res = resolutions[i] ?? { choice: 'keep' as const };
      if (res.choice === 'skip') {
        skipped++;
        ids.push(null);
        continue;
      }
      const alreadyReplaced = res.choice === 'replace' && !!res.existingId && replacedIds.has(res.existingId);
      const target = res.choice === 'replace' && res.existingId && !alreadyReplaced
        ? working.find((d) => d.id === res.existingId && d.origin !== 'builtin')
        : undefined;
      if (res.choice === 'replace' && res.existingId && !target && !alreadyReplaced) {
        // The design to replace vanished (for example, deleted in another window).
        // Do not silently add it as a new design or exceed the custom-design limit.
        skipped++;
        ids.push(null);
        continue;
      }
      if (target && res.expectedUpdatedAt && target.updatedAt !== res.expectedUpdatedAt) {
        // The target changed after the import was planned; never overwrite a newer edit.
        skipped++;
        ids.push(null);
        continue;
      }
      const d: Design = JSON.parse(JSON.stringify(raw));
      if (target) {
        const next: Design = {
          ...d,
          id: target.id,
          name: target.name,
          origin: target.origin,
          presetKey: undefined,
          createdAt: target.createdAt,
          updatedAt: now,
        };
        const idx = working.findIndex((x) => x.id === target.id);
        working[idx] = next;
        replacedIds.add(target.id);
        replaced.push(next);
        ids.push(next.id);
        continue;
      }
      if (!d.id || working.some((x) => x.id === d.id)) d.id = newId('design');
      const id = d.id;
      d.origin = 'imported';
      d.presetKey = undefined;
      d.name = uniqueName(d.name || 'Imported Design', working);
      d.updatedAt = now;
      working.push(d);
      added.push(d);
      ids.push(id);
    }
    if (added.length || replaced.length) this.set({ designs: working });
    return { added, replaced, skipped, ids };
  }

  /**
   * Restore saved settings from a backup bundle inside the import transaction. Design ids
   * are remapped to the final imported/replaced ids; missing references are dropped safely.
   */
  importBundleSettings(raw: unknown, idMap: Map<string, string>, skippedIds?: Set<string>): boolean {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    try {
      const settings = this.buildSettings(raw);
      const mapId = (id: string | null | undefined): string | null => {
        if (!id) return null;
        if (idMap.has(id)) return idMap.get(id) ?? null;
        // A skipped bundle design must not resolve through a same-id design already in the library.
        if (skippedIds?.has(id)) return null;
        return id;
      };
      const exists = (id: string | null): id is string => !!id && !!this.getDesign(id);
      const currentDefault = exists(this.state.settings.defaultDesignId) ? this.state.settings.defaultDesignId : null;
      const mappedDefault = mapId(settings.defaultDesignId);
      const defaultDesignId = exists(mappedDefault) ? mappedDefault : currentDefault ?? this.state.designs[0]?.id ?? null;
      const assignments: Record<string, string> = {};
      for (const [key, value] of Object.entries(settings.monitors.assignments ?? {})) {
        const mapped = mapId(typeof value === 'string' ? value : null);
        if (exists(mapped)) assignments[key] = mapped;
      }
      const dayNight: Settings['monitors']['dayNight'] = {};
      for (const [key, schedule] of Object.entries(settings.monitors.dayNight ?? {})) {
        const day = mapId(schedule.dayDesignId);
        const night = mapId(schedule.nightDesignId);
        dayNight[key] = {
          ...schedule,
          dayDesignId: exists(day) ? day : null,
          nightDesignId: exists(night) ? night : null,
        };
      }
      const saved = (Array.isArray(settings.windows?.saved) ? settings.windows.saved : []).flatMap((w) => {
        if (!w || typeof w.designId !== 'string') return [];
        const mapped = mapId(w.designId);
        if (!exists(mapped)) return [];
        return [{ ...w, designId: mapped }];
      });
      this.set({
        settings: {
          ...settings,
          defaultDesignId,
          monitors: { ...settings.monitors, assignments, dayNight },
          windows: { ...settings.windows, saved },
        },
      });
      return true;
    } catch {
      return false;
    }
  }

  /** Import validated designs, keeping both copies on a name clash (older callers). */
  importDesigns(designs: Design[], asBundle = false): Design[] {
    void asBundle;
    return this.importDesignsResolved(designs, designs.map(() => ({ choice: 'keep' as const }))).added;
  }

  restorePreset() {
    // Built-ins are always reloaded fresh from code; stored copies never replace them.
    const builtins = cloneBuiltins();
    this.set({ designs: [...builtins, ...this.state.designs.filter((d) => d.origin !== 'builtin')] });
  }

  updateSettings(patch: Partial<Settings> | ((s: Settings) => Settings)) {
    const next = typeof patch === 'function' ? patch(this.state.settings) : deepMerge(this.state.settings, patch);
    this.set({ settings: next });
  }

  resetSettings() {
    const keepShortcuts = this.state.settings.shortcuts;
    this.set({ settings: { ...defaultSettings(), shortcuts: keepShortcuts } });
  }

  assignMonitor(monitorKey: string, designId: string | null) {
    const assignments = { ...this.state.settings.monitors.assignments };
    if (designId) assignments[monitorKey] = designId;
    else delete assignments[monitorKey];
    this.updateSettings({ monitors: { ...this.state.settings.monitors, assignments } });
  }

  /* ----- Alarms ----- */
  addAlarm(partial: Partial<Alarm> = {}): Alarm {
    const a = createAlarm(partial);
    this.set({ alarms: [...this.state.alarms, a] });
    return a;
  }
  updateAlarm(id: string, patch: Partial<Alarm>) {
    this.set({ alarms: this.state.alarms.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  }
  deleteAlarm(id: string) {
    this.set({ alarms: this.state.alarms.filter((a) => a.id !== id) });
  }

  /* ----- Collections ----- */
  createCollection(name: string): Collection {
    const clean = name.trim().slice(0, 60) || 'Collection';
    const existing = this.state.collections.find((c) => c.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    const c: Collection = { id: newId('col'), name: clean, designIds: [], createdAt: new Date().toISOString() };
    this.set({ collections: [...this.state.collections, c] });
    return c;
  }
  renameCollection(id: string, name: string): boolean {
    const clean = name.trim().slice(0, 60);
    if (!clean) return false;
    if (this.state.collections.some((c) => c.id !== id && c.name.toLowerCase() === clean.toLowerCase())) return false;
    this.set({ collections: this.state.collections.map((c) => (c.id === id ? { ...c, name: clean } : c)) });
    return true;
  }
  deleteCollection(id: string) {
    this.set({ collections: this.state.collections.filter((c) => c.id !== id) });
  }
  /** Move a collection up or down in the chosen Library section order. */
  reorderCollection(id: string, delta: -1 | 1): boolean {
    const list = [...this.state.collections];
    const i = list.findIndex((c) => c.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    this.set({ collections: list });
    return true;
  }
  toggleInCollection(collectionId: string, designId: string) {
    this.set({
      collections: this.state.collections.map((c) =>
        c.id === collectionId ? { ...c, designIds: c.designIds.includes(designId) ? c.designIds.filter((x) => x !== designId) : [...c.designIds, designId] } : c
      ),
    });
  }
  addToCollection(collectionId: string, designId: string): boolean {
    const c = this.state.collections.find((x) => x.id === collectionId);
    if (!c || c.designIds.includes(designId)) return false;
    this.set({ collections: this.state.collections.map((x) => (x.id === collectionId ? { ...x, designIds: [...x.designIds, designId] } : x)) });
    return true;
  }
  removeFromCollection(collectionId: string, designId: string): boolean {
    const c = this.state.collections.find((x) => x.id === collectionId);
    if (!c || !c.designIds.includes(designId)) return false;
    this.set({ collections: this.state.collections.map((x) => (x.id === collectionId ? { ...x, designIds: x.designIds.filter((d) => d !== designId) } : x)) });
    return true;
  }
  /** Move a design out of one collection and to the end of another, keeping any other memberships. */
  moveDesignBetweenCollections(fromCollectionId: string, toCollectionId: string, designId: string): boolean {
    if (fromCollectionId === toCollectionId) return false;
    const from = this.state.collections.find((c) => c.id === fromCollectionId);
    const to = this.state.collections.find((c) => c.id === toCollectionId);
    if (!from || !to || !from.designIds.includes(designId)) return false;
    this.set({
      collections: this.state.collections.map((c) => {
        if (c.id === fromCollectionId) return { ...c, designIds: c.designIds.filter((d) => d !== designId) };
        if (c.id === toCollectionId) return { ...c, designIds: c.designIds.includes(designId) ? c.designIds : [...c.designIds, designId] };
        return c;
      }),
    });
    return true;
  }
  /** Move a collection to an absolute index (drag-and-drop order). */
  moveCollectionTo(id: string, toIndex: number): boolean {
    const list = [...this.state.collections];
    const from = list.findIndex((c) => c.id === id);
    const to = Math.max(0, Math.min(list.length - 1, Math.trunc(toIndex)));
    if (from < 0 || to === from) return false;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    this.set({ collections: list });
    return true;
  }
  /** Move a design to an absolute index inside its collection (drag-and-drop order). */
  moveCollectionDesignTo(collectionId: string, designId: string, toIndex: number): boolean {
    const c = this.state.collections.find((x) => x.id === collectionId);
    if (!c) return false;
    const ids = [...c.designIds];
    const from = ids.indexOf(designId);
    const to = Math.max(0, Math.min(ids.length - 1, Math.trunc(toIndex)));
    if (from < 0 || to === from) return false;
    const [item] = ids.splice(from, 1);
    ids.splice(to, 0, item);
    this.set({ collections: this.state.collections.map((x) => (x.id === collectionId ? { ...x, designIds: ids } : x)) });
    return true;
  }
  /** Add or move several designs into one collection in a single saved change. */
  applyDesignsToCollection(collectionId: string, designIds: string[], mode: 'add' | 'move'): number {
    if (!this.state.collections.some((c) => c.id === collectionId)) return 0;
    const valid = new Set(this.state.designs.map((d) => d.id));
    const ids = designIds.filter((id) => valid.has(id));
    if (ids.length === 0) return 0;
    const { collections, changed } = collectionAfterBulk(this.state.collections, collectionId, ids, mode);
    if (changed === 0) return 0;
    this.set({ collections });
    return changed;
  }
  /** Move a design up or down inside its collection's chosen order. */
  reorderCollectionDesign(collectionId: string, designId: string, delta: -1 | 1): boolean {
    const c = this.state.collections.find((x) => x.id === collectionId);
    if (!c) return false;
    const ids = [...c.designIds];
    const i = ids.indexOf(designId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return false;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    this.set({ collections: this.state.collections.map((x) => (x.id === collectionId ? { ...x, designIds: ids } : x)) });
    return true;
  }

  /* ----- Reusable components ----- */

  getComponent(id: string | null | undefined): ReusableComponent | undefined {
    return this.state.components.find((c) => c.id === id);
  }

  /** Save elements from the canvas as a reusable component. Coordinates become relative to the component box. */
  saveComponent(name: string, elements: DesignElement[]): ReusableComponent | null {
    if (!Array.isArray(elements) || elements.length === 0) return null;
    const cloned = (JSON.parse(JSON.stringify(elements)) as DesignElement[]).slice(0, 80);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of cloned) {
      const hw = el.size.width / 2;
      const hh = el.size.height / 2;
      minX = Math.min(minX, el.position.x - hw);
      minY = Math.min(minY, el.position.y - hh);
      maxX = Math.max(maxX, el.position.x + hw);
      maxY = Math.max(maxY, el.position.y + hh);
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
    const clamp = (v: number) => Math.max(8, Math.min(4000, Math.round(v)));
    const width = clamp(maxX - minX);
    const height = clamp(maxY - minY);
    cloned.forEach((el, i) => {
      el.position = { x: el.position.x - minX, y: el.position.y - minY };
      el.z = i + 1;
    });
    const cleanName = (name || '').replace(/[\u0000-\u001F]/g, '').trim().slice(0, 60) || 'Component';
    const component: ReusableComponent = {
      id: newId('cmp'),
      name: cleanName,
      width,
      height,
      elements: cloned,
      createdAt: new Date().toISOString(),
      source: 'user',
    };
    this.set({ components: [component, ...this.state.components].slice(0, 100) });
    this.syncRuntimeRegistries();
    toast({ title: 'Component saved', body: component.name, tone: 'success' });
    return component;
  }

  deleteComponent(id: string): boolean {
    const exists = this.state.components.some((c) => c.id === id);
    if (!exists) return false;
    this.set({ components: this.state.components.filter((c) => c.id !== id) });
    this.syncRuntimeRegistries();
    return true;
  }

  /* ----- Marketplace ----- */

  /** Push the current components and plugin shaders into the render registries. */
  syncRuntimeRegistries() {
    try {
      setRuntimeComponents(this.state.components);
      registerPluginShaders(this.state.marketplace?.shaders ?? []);
    } catch (e) {
      console.warn('Could not update runtime registries', e);
    }
  }

  /** Download and cache every catalog. Falls back to the cached copy per source on errors. */
  async syncMarketplace(force = true): Promise<{ updated: number; errors: string[] }> {
    const m = this.state.marketplace;
    const sources = m.sources;
    const catalogs = { ...m.catalogs };
    const errors: string[] = [];
    let updated = 0;
    for (const source of sources) {
      const cached = catalogs[source.id];
      if (!force && cached && Date.now() - cached.fetchedAt < 15 * 60 * 1000) continue;
      try {
        const catalog = await fetchCatalog(source.url);
        catalogs[source.id] = { fetchedAt: Date.now(), catalog };
        updated++;
      } catch (e) {
        errors.push(`${source.name}: ${(e as Error).message}`);
      }
    }
    if (updated > 0 || errors.length > 0) {
      this.set({ marketplace: { ...this.state.marketplace, catalogs } }, true, false);
    }
    // A refreshed catalog can change packages while item ids stay the same.
    if (updated > 0) clearPreviews();
    if (errors.length > 0 && updated === 0 && sources.length > 0) {
      const hasCache = sources.some((s) => !!this.state.marketplace.catalogs[s.id]);
      toast({
        title: 'Marketplace sync failed',
        body: hasCache ? `${errors[0]} Showing the cached catalog.` : errors[0],
        tone: 'warn',
      });
    }
    return { updated, errors };
  }

  /** Add a third-party source from `owner/repo` or an HTTPS catalog.json URL. */
  addMarketplaceSource(input: string, name?: string): MarketplaceSource | null {
    const url = normalizeSourceUrl(input);
    if (!url) {
      toast({ title: 'Invalid marketplace address', body: 'Use owner/repo or an https:// link to a catalog.json file.', tone: 'warn' });
      return null;
    }
    const existing = this.state.marketplace.sources.find((s) => s.url === url);
    if (existing) {
      toast({ title: 'Source already added', body: existing.name, tone: 'info' });
      return existing;
    }
    const official = url === OFFICIAL_CATALOG_URL;
    let suggested = '';
    try {
      const u = new URL(url);
      suggested = u.hostname === 'raw.githubusercontent.com' ? u.pathname.replace(/^\/+|\/main\/marketplace\/catalog\.json$/g, '').replace(/\//g, '/') : u.hostname;
    } catch {
      suggested = 'Source';
    }
    const cleanName = (name || '').replace(/[\u0000-\u001F]/g, '').trim().slice(0, 60) || suggested.slice(0, 60) || 'Marketplace source';
    const source: MarketplaceSource = {
      id: official ? 'official' : sourceIdForUrl(url),
      name: cleanName,
      url,
      official,
      addedAt: new Date().toISOString(),
    };
    this.set({ marketplace: { ...this.state.marketplace, sources: [...this.state.marketplace.sources, source] } });
    return source;
  }

  removeMarketplaceSource(id: string): boolean {
    const m = this.state.marketplace;
    const source = m.sources.find((s) => s.id === id);
    if (!source) return false;
    if (source.official) {
      toast({ title: 'The official source stays', body: 'You can turn off nothing here, but you can add and remove other sources.', tone: 'info' });
      return false;
    }
    const catalogs = { ...m.catalogs };
    delete catalogs[id];
    this.set({ marketplace: { ...m, sources: m.sources.filter((s) => s.id !== id), catalogs } });
    return true;
  }

  /** Download one catalog item and install its designs, components and shaders locally. */
  async installMarketplaceItem(sourceId: string, catalogId: string): Promise<{ ok: boolean; error?: string }> {
    const fail = (error: string) => {
      toast({ title: 'Install failed', body: error, tone: 'error' });
      return { ok: false, error };
    };
    const source = this.state.marketplace.sources.find((s) => s.id === sourceId);
    if (!source) return fail('The marketplace source is not in your list.');
    let cached = this.state.marketplace.catalogs[sourceId];
    if (!cached || !cached.catalog.items.some((i) => i.id === catalogId)) {
      await this.syncMarketplace(true);
      cached = this.state.marketplace.catalogs[sourceId];
    }
    const item = cached?.catalog.items.find((i) => i.id === catalogId);
    if (!item) return fail('The item is not in the catalog. Sync and try again.');
    let pkg;
    try {
      pkg = await fetchPackage(source.url, item);
    } catch (e) {
      return fail((e as Error).message || 'Could not download the item.');
    }

    const now = new Date().toISOString();
    // Replacing an older install of the same item: drop the old contributions first.
    const prev = this.state.marketplace.installed.find((it) => it.sourceId === sourceId && it.catalogId === catalogId);
    let designs = this.state.designs;
    let components = this.state.components;
    let shaders = this.state.marketplace.shaders;
    let installed = this.state.marketplace.installed;
    if (prev) {
      // Keep any design that another install record still points at.
      const otherIds = new Set(installed.filter((it) => it.installId !== prev.installId).flatMap((it) => it.designIds ?? []));
      const dIds = new Set(prev.designIds.filter((id) => !otherIds.has(id)));
      const cIds = new Set(prev.componentIds);
      const sIds = new Set(prev.shaderIds);
      designs = designs.filter((d) => !(dIds.has(d.id) && d.origin === 'imported'));
      components = components.filter((c) => !cIds.has(c.id));
      shaders = shaders.filter((s) => !sIds.has(s.id));
      installed = installed.filter((it) => it.installId !== prev.installId);
    }

    const newDesigns: Design[] = [];
    const usedIds = new Set(designs.map((d) => d.id));
    const addDesign = (raw: unknown): string | null => {
      const res = validateDesign(raw);
      if (!res.ok || !res.design) return null;
      const d = res.design;
      // An identical copy already in the library (for example from an older version that
      // lost its installed record): adopt it instead of adding "Name 2".
      const fingerprint = designFingerprint(d);
      const baseKey = baseNameKey(d.name || 'Marketplace Design');
      const pool = [...designs, ...newDesigns];
      // Only adopt another marketplace copy. Built-ins and user designs stay untouched.
      const existing = pool.find((x) => x.origin === 'imported' && baseNameKey(x.name) === baseKey && designFingerprint(x) === fingerprint);
      if (existing) {
        if (existing.name !== d.name) {
          const target = uniqueName(d.name, pool, existing.id);
          const staged = newDesigns.findIndex((x) => x.id === existing.id);
          if (staged >= 0) newDesigns[staged] = { ...newDesigns[staged], name: target };
          else designs = designs.map((x) => (x.id === existing.id ? { ...x, name: target } : x));
        }
        return existing.id;
      }
      if (usedIds.has(d.id)) d.id = newId('design');
      usedIds.add(d.id);
      d.origin = 'imported';
      d.presetKey = undefined;
      d.updatedAt = now;
      d.name = uniqueName(d.name || 'Marketplace Design', [...designs, ...newDesigns]);
      newDesigns.push(d);
      return d.id;
    };

    const designIds: string[] = [];
    const componentIds: string[] = [];
    const shaderIds: string[] = [];

    if (pkg.kind === 'design') {
      const id = addDesign(pkg.design);
      if (id) designIds.push(id);
    } else {
      for (const raw of pkg.designs ?? []) {
        const id = addDesign(raw);
        if (id) designIds.push(id);
      }
      const usedComp = new Set(components.map((c) => c.id));
      for (const raw of pkg.components ?? []) {
        const c = sanitizeComponent(raw, 'plugin', pkg.id);
        if (!c) continue;
        c.source = 'plugin';
        c.pluginId = pkg.id;
        if (usedComp.has(c.id)) c.id = newId('cmp');
        usedComp.add(c.id);
        componentIds.push(c.id);
        components = [...components, c];
      }
      const usedShader = new Set(shaders.map((s) => s.id));
      for (const s of pkg.shaders ?? []) {
        if (usedShader.has(s.id)) continue;
        usedShader.add(s.id);
        shaderIds.push(s.id);
        shaders = [...shaders, s];
      }
    }

    if (designIds.length + componentIds.length + shaderIds.length === 0) {
      return fail('This package has no installable content.');
    }
    const customCount = designs.filter((d) => d.origin !== 'builtin').length;
    const capacity = libraryCapacityError(customCount, newDesigns.length);
    if (capacity) return fail(capacity);

    const record: InstalledMarketplaceItem = {
      installId: newId('mkt'),
      catalogId: pkg.id,
      sourceId,
      kind: pkg.kind as MarketplaceKind,
      name: pkg.name,
      version: pkg.version,
      installedAt: now,
      designIds,
      componentIds,
      shaderIds,
    };
    this.set({
      designs: [...designs, ...newDesigns],
      components,
      marketplace: { ...this.state.marketplace, installed: [...installed, record], shaders },
    });
    this.syncRuntimeRegistries();
    toast({ title: 'Installed', body: pkg.name, tone: 'success' });
    return { ok: true };
  }

  /** Remove an installed item and everything it added. */
  uninstallMarketplaceItem(installId: string): boolean {
    const m = this.state.marketplace;
    const rec = m.installed.find((it) => it.installId === installId);
    if (!rec) return false;
    const dIds = new Set(rec.designIds);
    const cIds = new Set(rec.componentIds);
    const sIds = new Set(rec.shaderIds);
    // A shared design (also used by another installed item) stays in the library.
    const shared = new Set(m.installed.filter((it) => it.installId !== installId).flatMap((it) => it.designIds ?? []));
    const removedDesignIds = new Set(this.state.designs.filter((d) => dIds.has(d.id) && !shared.has(d.id) && d.origin === 'imported').map((d) => d.id));
    const assignments = { ...this.state.settings.monitors.assignments };
    for (const k of Object.keys(assignments)) if (removedDesignIds.has(assignments[k])) delete assignments[k];
    this.set({
      designs: this.state.designs.filter((d) => !removedDesignIds.has(d.id)),
      components: this.state.components.filter((c) => !cIds.has(c.id)),
      favorites: this.state.favorites.filter((f) => !removedDesignIds.has(f)),
      collections: this.state.collections.map((c) => ({ ...c, designIds: c.designIds.filter((x) => !removedDesignIds.has(x)) })),
      settings: {
        ...this.state.settings,
        monitors: {
          ...this.state.settings.monitors,
          assignments,
          dayNight: Array.from(removedDesignIds).reduce((map, id) => removeDesignFromSchedules(map, id), this.state.settings.monitors.dayNight),
        },
      },
      marketplace: { ...m, installed: m.installed.filter((it) => it.installId !== installId), shaders: m.shaders.filter((s) => !sIds.has(s.id)) },
    });
    this.syncRuntimeRegistries();
    toast({ title: 'Uninstalled', body: rec.name, tone: 'info' });
    return true;
  }

  /** True when this catalog item is installed from this source. */
  isMarketplaceItemInstalled(sourceId: string, catalogId: string): boolean {
    return isItemInstalled(this.state.marketplace, sourceId, catalogId);
  }
}

export const appStore = new AppStore();

export function useApp(): AppState {
  return useSyncExternalStore(appStore.subscribe, appStore.getSnapshot, appStore.getSnapshot);
}
