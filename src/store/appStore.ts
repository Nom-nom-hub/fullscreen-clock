import { useSyncExternalStore } from 'react';
import type {
  Alarm,
  BackupMeta,
  BackupReason,
  Collection,
  Design,
  DesignElement,
  DesignPlaylist,
  DesignVersion,
  InstalledMarketplaceItem,
  MarketplaceData,
  MarketplaceKind,
  MarketplaceSource,
  ReusableComponent,
  Settings,
  ShortcutMap,
  TimerSnapshot,
} from '../schema/types';
import { SCHEMA_VERSION } from '../schema/types';
import { createAlarm, createDesign, defaultSettings, newId } from '../schema/defaults';
import { sanitizeComponent, validateDesign } from '../schema/validate';
import { MAX_LIBRARY_DESIGNS, libraryCapacityError } from '../schema/portable';
import { activeAdapter, type PersistedState } from '../storage/state';
import { threeWayMerge } from '../services/stateMerge';
import { BUILTIN_PRESETS } from '../presets';
import { applyDesignRemap, baseNameKey, dedupeDesigns, designFingerprint } from '../services/dedupe';
import { clearPreviews } from '../marketplace/previews';
import { toast } from '../services/notify';
import { defaultTimerSnapshot, isPersistedStateShaped, maxBackupTotalBytes, shouldAutoBackup } from '../services/backups';
import { utilities } from '../services/timers';
import { mergeRestoredDesigns, repairRestoredState } from '../services/backupRepair';
import { inspectFullBackup } from '../schema/backup';
import type { MonitorLike } from '../services/monitors';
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
import {
  BACKUPS_MIGRATION,
  DEFAULT_ROTATE_MINUTES,
  PLAYLIST_SCHEMA_VERSION,
  PLAYLISTS_MIGRATION,
  STATE_SCHEMA_VERSION,
  DISPLAYS_MIGRATION,
  defaultDayWindows,
  parseClockMinutes,
  removePlaylistFromMonitors,
  sanitizePlaylist,
} from '../services/playlist';
import {
  addCollectionDesign,
  collectionAfterBulk,
  moveCollectionByStep,
  moveCollectionDesignToIndex,
  moveCollectionToIndex,
  moveDesignBetweenCollectionLists,
  removeCollectionDesign,
  reorderCollectionDesignByStep,
  sanitizeCollections,
  toggleCollectionDesign,
} from './collectionHelpers';
import { remapBundleSettings, resolveImportDesigns, uniqueName, type ImportResolution } from './importHelpers';
import {
  HOUR_CYCLE_ALL_MIGRATION,
  HOUR_CYCLE_MIGRATION,
  buildSettings,
  cloneDesign,
  deepMerge,
  designContent,
  sanitiseHistory,
  sanitiseComponents,
  stateFromPersisted,
  versionLabel,
} from './stateHydration';
import { applyMarketplacePackage, uninstallMarketplacePatch } from './marketplaceHelpers';
import { buildUserComponent } from './componentHelpers';
export { HOUR_CYCLE_ALL_MIGRATION, HOUR_CYCLE_MIGRATION, migrateAllHourCycles, migrateInstalledHourCycles } from './stateHydration';

export interface AppState {
  ready: boolean;
  schemaVersion: number;
  designs: Design[]; // built-ins first, then user designs
  playlists: DesignPlaylist[];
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
  /** Stopwatch, countdown and pomodoro snapshot saved with the state and carried by backups. */
  timers: TimerSnapshot;
}

export type FullRestoreMode = 'replace' | 'merge';

export interface FullRestoreOutcome {
  ok: boolean;
  mode: FullRestoreMode;
  addedDesigns: number;
  skippedByCapacity: number;
  /** Plain line describing what the restore did. */
  note: string;
  /** One plain line when missing pieces were removed, else null. */
  repairNote: string | null;
  error?: string;
}

function cloneBuiltins(): Design[] {
  return BUILTIN_PRESETS.map((p) => JSON.parse(JSON.stringify(p)) as Design);
}

function uniquePlaylistName(name: string, playlists: DesignPlaylist[]): string {
  const taken = new Set(playlists.map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`.toLowerCase())) n += 1;
  return `${name} ${n}`;
}

/** Add a day window for a new design by splitting the last existing window in half. */
function appendDayWindow(playlist: DesignPlaylist, designId: string): DesignPlaylist['dayWindows'] {
  const windows = [...playlist.dayWindows];
  if (windows.length === 0) return defaultDayWindows([designId]);
  const last = windows[windows.length - 1];
  const start = parseClockMinutes(last.start);
  const endRaw = parseClockMinutes(last.end);
  const end = endRaw === 0 ? 1440 : endRaw;
  if (start === null || end === null || end <= start) return [...windows, ...defaultDayWindows([designId])];
  const mid = Math.round((start + end) / 2);
  const fmt = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  windows[windows.length - 1] = { ...last, end: mid >= 1440 ? '00:00' : fmt(mid) };
  return [...windows, { designId, start: fmt(mid), end: mid >= 1440 ? '00:00' : fmt(end) }];
}

export class AppStore {
  state: AppState = {
    ready: false,
    schemaVersion: STATE_SCHEMA_VERSION,
    designs: [],
    playlists: [],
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
    timers: defaultTimerSnapshot(),
  };
  private restoreNote: string | null = null;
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
    // Timers live in their own store; capture the live snapshot so saved state and backups include it.
    return { ...this.buildPersistedFrom(this.state), timers: utilities.snapshot() };
  }

  /** One-line note from the last automatic-copy restore, cleared when read. */
  takeRestoreNote(): string | null {
    const note = this.restoreNote;
    this.restoreNote = null;
    return note;
  }

  private buildPersistedFrom(s: AppState): PersistedState {
    return {
      version: 1,
      schemaVersion: STATE_SCHEMA_VERSION,
      designs: s.designs.filter((d) => d.origin !== 'builtin'),
      playlists: s.playlists,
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
      timers: s.timers,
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
      const refreshed = stateFromPersisted(loaded, cloneBuiltins());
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
      const mergedState = stateFromPersisted(merged, cloneBuiltins());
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
        schemaVersion: STATE_SCHEMA_VERSION,
        designs: builtins,
        playlists: [],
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
        migrations: [HOUR_CYCLE_MIGRATION, HOUR_CYCLE_ALL_MIGRATION, PLAYLISTS_MIGRATION, DISPLAYS_MIGRATION, BACKUPS_MIGRATION],
        timers: defaultTimerSnapshot(),
      };
      this.savedBase = this.buildPersisted();
      this.listeners.forEach((cb) => cb());
      this.syncRuntimeRegistries();
      return;
    }
    const fromLoaded = stateFromPersisted(loaded, builtins);
    const migratedNow =
      !Array.isArray(loaded.migrations) ||
      !loaded.migrations.includes(HOUR_CYCLE_MIGRATION) ||
      !loaded.migrations.includes(HOUR_CYCLE_ALL_MIGRATION) ||
      !loaded.migrations.includes(PLAYLISTS_MIGRATION) ||
      !loaded.migrations.includes(DISPLAYS_MIGRATION) ||
      !loaded.migrations.includes(BACKUPS_MIGRATION);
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
    utilities.restoreSnapshot(fromLoaded.timers);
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
    const cfg = this.state.settings.backups;
    const keep = cfg?.keep ?? 10;
    const maxTotalBytes = maxBackupTotalBytes(cfg?.maxTotalMB);
    let meta: BackupMeta | null = null;
    try {
      meta = await adapter.createBackup(this.buildPersisted(), reason, keep, maxTotalBytes);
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

  /** Restore a local safety copy. A safety backup of the current state is taken first. */
  async restoreBackup(id: string, opts: { silent?: boolean; monitors?: MonitorLike[] } = {}): Promise<boolean> {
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
      const parsed = stateFromPersisted(payload, builtins);
      // Self-repair: drop links to missing designs, playlists and displays; 1.12 fallback applies.
      const repaired = repairRestoredState(parsed, opts.monitors ?? null);
      const restored = repaired.state;
      const revisionBeforeRestore = this.state.revision;
      // A restored backup replaces the database on purpose: base it on the current revision.
      restored.revision = revisionBeforeRestore;
      if (restored.lastBackupAt === null) restored.lastBackupAt = Date.now();
      this.state = { ...this.state, ...restored, recoveredFromBackup: false };
      utilities.restoreSnapshot(restored.timers);
      this.restoreNote = repaired.note;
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
      if (!opts.silent) toast({ title: 'Backup restored', body: repaired.note ? `${restored.designs.length - builtins.length} of your designs restored. ${repaired.note}` : `${restored.designs.length - builtins.length} of your designs restored.`, tone: 'success' });
      return true;
    } catch (e) {
      console.warn('restoreBackup failed', e);
      this.restoreSnapshot(previous);
      if (!opts.silent) toast({ title: 'Could not restore backup', body: 'Try again or export the state first.', tone: 'error' });
      return false;
    }
  }

  /**
   * Restore or merge a full backup file after the user confirmed the preview.
   * Replace swaps the whole setup; merge adds missing designs and keeps current settings.
   * Both modes repair missing links, apply the 1.12 display fallback and keep a safety copy.
   */
  async restoreFullBackup(
    text: string,
    mode: FullRestoreMode,
    opts: { silent?: boolean; monitors?: MonitorLike[] } = {},
  ): Promise<FullRestoreOutcome> {
    const fail = (error: string): FullRestoreOutcome => ({
      ok: false,
      mode,
      addedDesigns: 0,
      skippedByCapacity: 0,
      note: '',
      repairNote: null,
      error,
    });
    const inspected = inspectFullBackup(text);
    if (!inspected.ok) return fail(inspected.error);
    if (!inspected.canRestore || !inspected.payload) return fail(inspected.warnings[0] || 'This backup cannot be restored.');
    const payload = inspected.payload;
    const previous = this.state;
    const builtins = cloneBuiltins();
    try {
      await this.createBackup('pre-restore', { silent: true });
      const asPersisted: PersistedState = {
        version: 1,
        schemaVersion: inspected.schemaVersion,
        designs: Array.isArray(payload.designs) ? payload.designs : [],
        playlists: Array.isArray(payload.playlists) ? payload.playlists : [],
        settings: payload.settings,
        alarms: Array.isArray(payload.alarms) ? payload.alarms : [],
        collections: Array.isArray(payload.collections) ? payload.collections : [],
        favorites: Array.isArray(payload.favorites) ? payload.favorites : [],
        history: Array.isArray(payload.history) ? payload.history : [],
        components: Array.isArray(payload.components) ? payload.components : [],
        marketplace: payload.marketplace,
        timers: payload.timers,
        migrations: [],
      };
      const incoming = stateFromPersisted(asPersisted, builtins);
      let addedDesigns = 0;
      let skippedByCapacity = 0;
      let repairedState: AppState;
      let repairLine: string | null = null;
      let timersForRestore: TimerSnapshot;
      if (mode === 'replace') {
        const repaired = repairRestoredState(incoming, opts.monitors ?? null);
        repairedState = { ...this.state, ...repaired.state };
        repairLine = repaired.note;
        timersForRestore = repaired.state.timers;
      } else {
        const mergedDesigns = mergeRestoredDesigns(this.state.designs, incoming.designs);
        addedDesigns = mergedDesigns.added.length;
        skippedByCapacity = mergedDesigns.skippedByCapacity;
        const mergedState = { ...this.state, designs: mergedDesigns.designs };
        const repaired = repairRestoredState(mergedState, opts.monitors ?? null);
        repairedState = repaired.state;
        repairLine = repaired.note;
        // Merge keeps current settings, including the timer setup.
        timersForRestore = this.state.timers;
      }
      const revisionBeforeRestore = this.state.revision;
      const next = { ...repairedState, revision: revisionBeforeRestore };
      if (next.lastBackupAt === null || next.lastBackupAt === undefined) next.lastBackupAt = Date.now();
      this.state = { ...this.state, ...next, recoveredFromBackup: false };
      utilities.restoreSnapshot(timersForRestore);
      this.restoreNote = repairLine;
      this.dirtySinceBackup = false;
      this.listeners.forEach((cb) => cb());
      this.syncRuntimeRegistries();
      const saved = await this.persistNow({ mergeOnConflict: false });
      if (!saved) {
        if (this.state.revision === revisionBeforeRestore) this.restoreSnapshot(previous);
        return fail('Another window saved newer data. The backup was not written; try again.');
      }
      const custom = repairedState.designs.filter((d) => d.origin !== 'builtin').length;
      const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
      const restoredParts = [
        custom > 0 ? plural(custom, 'design', 'designs') : null,
        repairedState.playlists.length > 0 ? plural(repairedState.playlists.length, 'playlist', 'playlists') : null,
        repairedState.collections.length > 0 ? plural(repairedState.collections.length, 'collection', 'collections') : null,
        repairedState.alarms.length > 0 ? plural(repairedState.alarms.length, 'alarm', 'alarms') : null,
      ].filter((part): part is string => part !== null);
      const restoredList = restoredParts.length > 1 ? `${restoredParts.slice(0, -1).join(', ')} and ${restoredParts[restoredParts.length - 1]}` : restoredParts[0] ?? '';
      const note = mode === 'replace'
        ? restoredParts.length > 0
          ? `Restored ${restoredList}.`
          : 'Restored your settings. This backup had no custom designs, playlists, collections or alarms.'
        : addedDesigns > 0
          ? `Added ${plural(addedDesigns, 'missing design', 'missing designs')}. Your current settings stayed as they were.${skippedByCapacity ? ` ${plural(skippedByCapacity, 'more design', 'more designs')} did not fit in the library limit.` : ''}`
          : 'No missing designs were found. Your current setup stayed as it was.';
      if (!opts.silent) {
        toast({
          title: mode === 'replace' ? 'Backup restored' : 'Backup merged',
          body: repairLine ? `${note} ${repairLine}` : note,
          tone: 'success',
        });
      }
      return { ok: true, mode, addedDesigns, skippedByCapacity, note, repairNote: repairLine };
    } catch (e) {
      console.warn('restoreFullBackup failed', e);
      this.restoreSnapshot(previous);
      if (!opts.silent) toast({ title: 'Could not restore backup', body: 'Your current setup was kept. Try again or export a backup first.', tone: 'error' });
      return fail('The backup could not be restored. Your current setup was kept.');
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
  importDesignsResolved(designs: Design[], resolutions: ImportResolution[]): {
    added: Design[];
    replaced: Design[];
    skipped: number;
    ids: (string | null)[];
  } {
    const result = resolveImportDesigns(this.state.designs, designs, resolutions, new Date().toISOString());
    if (result.added.length || result.replaced.length) this.set({ designs: result.designs });
    return { added: result.added, replaced: result.replaced, skipped: result.skipped, ids: result.ids };
  }

  /**
   * Restore saved settings from a backup bundle inside the import transaction. Design ids
   * are remapped to the final imported/replaced ids; missing references are dropped safely.
   */
  importBundleSettings(raw: unknown, idMap: Map<string, string>, skippedIds?: Set<string>): boolean {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
    try {
      const settings = buildSettings(raw);
      const exists = (id: string | null): id is string => !!id && !!this.getDesign(id);
      const currentDefault = exists(this.state.settings.defaultDesignId) ? this.state.settings.defaultDesignId : null;
      const next = remapBundleSettings(settings, idMap, skippedIds, currentDefault, this.state.designs[0]?.id, exists);
      this.set({ settings: next });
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
    const playlists = { ...this.state.settings.monitors.playlists };
    if (designId) delete playlists[monitorKey];
    this.updateSettings({ monitors: { ...this.state.settings.monitors, assignments, playlists } });
  }

  /** One picker for a display: a design, a playlist, or nothing. */
  assignMonitorTarget(monitorKey: string, target: string) {
    const assignments = { ...this.state.settings.monitors.assignments };
    const playlists = { ...this.state.settings.monitors.playlists };
    if (target.startsWith('playlist:')) {
      const id = target.slice('playlist:'.length);
      if (this.state.playlists.some((p) => p.id === id)) {
        playlists[monitorKey] = id;
        delete assignments[monitorKey];
      }
    } else if (target.startsWith('design:')) {
      const id = target.slice('design:'.length);
      if (id) {
        assignments[monitorKey] = id;
        delete playlists[monitorKey];
      }
    } else {
      delete assignments[monitorKey];
      delete playlists[monitorKey];
    }
    this.updateSettings({ monitors: { ...this.state.settings.monitors, assignments, playlists } });
  }

  /* ----- Design playlists ----- */

  createPlaylist(name = ''): DesignPlaylist {
    const clean = name.trim().slice(0, 60) || uniquePlaylistName('Playlist', this.state.playlists);
    const now = new Date().toISOString();
    const playlist: DesignPlaylist = {
      schemaVersion: PLAYLIST_SCHEMA_VERSION,
      id: newId('pl'),
      name: clean,
      designIds: [],
      shape: 'rotate',
      rotateMinutes: DEFAULT_ROTATE_MINUTES,
      dayWindows: [],
      resumeDesignId: null,
      resumeAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.set({ playlists: [...this.state.playlists, playlist] });
    return playlist;
  }

  renamePlaylist(id: string, name: string): boolean {
    const clean = name.trim().slice(0, 60);
    if (!clean) return false;
    const existing = this.state.playlists.find((p) => p.id === id);
    if (!existing) return false;
    const clash = this.state.playlists.some((p) => p.id !== id && p.name.toLowerCase() === clean.toLowerCase());
    const nextName = clash ? uniquePlaylistName(clean, this.state.playlists.filter((p) => p.id !== id)) : clean;
    this.set({
      playlists: this.state.playlists.map((p) => (p.id === id ? { ...p, name: nextName, updatedAt: new Date().toISOString() } : p)),
    });
    return true;
  }

  deletePlaylist(id: string): boolean {
    if (!this.state.playlists.some((p) => p.id === id)) return false;
    const monitors = this.state.settings.monitors;
    this.set({
      playlists: this.state.playlists.filter((p) => p.id !== id),
      settings: {
        ...this.state.settings,
        monitors: { ...monitors, playlists: removePlaylistFromMonitors(monitors.playlists, id) },
      },
    });
    return true;
  }

  updatePlaylist(id: string, patch: Partial<Pick<DesignPlaylist, 'shape' | 'rotateMinutes'>>): boolean {
    const existing = this.state.playlists.find((p) => p.id === id);
    if (!existing) return false;
    const shape = patch.shape ?? existing.shape;
    let dayWindows = existing.dayWindows;
    if (shape === 'day' && dayWindows.length !== existing.designIds.length) {
      dayWindows = defaultDayWindows(existing.designIds);
    }
    const next = sanitizePlaylist({ ...existing, ...patch, shape, dayWindows, updatedAt: new Date().toISOString() });
    if (!next) return false;
    this.set({ playlists: this.state.playlists.map((p) => (p.id === id ? next : p)) });
    return true;
  }

  addDesignToPlaylist(id: string, designId: string): boolean {
    if (!this.getDesign(designId)) return false;
    const existing = this.state.playlists.find((p) => p.id === id);
    if (!existing || existing.designIds.includes(designId)) return false;
    const designIds = [...existing.designIds, designId];
    let dayWindows = [...existing.dayWindows];
    if (existing.shape === 'day') {
      dayWindows = appendDayWindow(existing, designId);
    }
    this.set({
      playlists: this.state.playlists.map((p) => (p.id === id
        ? { ...p, designIds, dayWindows, updatedAt: new Date().toISOString() }
        : p)),
    });
    return true;
  }

  removeDesignFromPlaylist(id: string, designId: string): boolean {
    const existing = this.state.playlists.find((p) => p.id === id);
    if (!existing) return false;
    const designIds = existing.designIds.filter((x) => x !== designId);
    const dayWindows = existing.dayWindows.filter((w) => w.designId !== designId);
    const resumeDesignId = existing.resumeDesignId === designId ? null : existing.resumeDesignId;
    const resumeAt = existing.resumeDesignId === designId ? null : existing.resumeAt;
    this.set({
      playlists: this.state.playlists.map((p) => (p.id === id
        ? { ...p, designIds, dayWindows, resumeDesignId, resumeAt, updatedAt: new Date().toISOString() }
        : p)),
    });
    return true;
  }

  movePlaylistDesign(id: string, designId: string, delta: -1 | 1): boolean {
    const existing = this.state.playlists.find((p) => p.id === id);
    if (!existing) return false;
    const from = existing.designIds.indexOf(designId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= existing.designIds.length) return false;
    const designIds = [...existing.designIds];
    [designIds[from], designIds[to]] = [designIds[to], designIds[from]];
    const winIndex = existing.dayWindows.findIndex((w) => w.designId === designId);
    const windows = [...existing.dayWindows];
    if (winIndex >= 0) {
      const targetIndex = winIndex + delta;
      if (targetIndex >= 0 && targetIndex < windows.length) {
        [windows[winIndex], windows[targetIndex]] = [windows[targetIndex], windows[winIndex]];
      }
    }
    // Keep the day windows aligned to the new design order.
    const byId = new Map(windows.map((w) => [w.designId, w]));
    const dayWindows = designIds.map((did) => byId.get(did) ?? defaultDayWindows([did])[0]);
    this.set({
      playlists: this.state.playlists.map((p) => (p.id === id
        ? { ...p, designIds, dayWindows, updatedAt: new Date().toISOString() }
        : p)),
    });
    return true;
  }

  setPlaylistDayWindow(id: string, designId: string, start: string, end: string): boolean {
    const existing = this.state.playlists.find((p) => p.id === id);
    if (!existing) return false;
    const s = parseClockMinutes(start);
    if (s === null) return false;
    const endClean = end === '24:00' ? '00:00' : end;
    if (endClean !== '00:00' && parseClockMinutes(endClean) === null) return false;
    const dayWindows = existing.dayWindows.map((w) => (w.designId === designId ? { ...w, start, end: endClean } : w));
    this.set({
      playlists: this.state.playlists.map((p) => (p.id === id ? { ...p, dayWindows, updatedAt: new Date().toISOString() } : p)),
    });
    return true;
  }

  /** Save the rotation position so the next clock or restart continues where it left off. */
  setPlaylistProgress(id: string, designId: string, since: number) {
    const existing = this.state.playlists.find((p) => p.id === id);
    if (!existing) return;
    if (existing.resumeDesignId === designId && existing.resumeAt === since) return;
    this.set({
      playlists: this.state.playlists.map((p) => (p.id === id ? { ...p, resumeDesignId: designId, resumeAt: since } : p)),
    });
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
    const next = moveCollectionByStep(this.state.collections, id, delta);
    if (!next) return false;
    this.set({ collections: next });
    return true;
  }
  toggleInCollection(collectionId: string, designId: string) {
    this.set({ collections: toggleCollectionDesign(this.state.collections, collectionId, designId) });
  }
  addToCollection(collectionId: string, designId: string): boolean {
    const next = addCollectionDesign(this.state.collections, collectionId, designId);
    if (!next) return false;
    this.set({ collections: next });
    return true;
  }
  removeFromCollection(collectionId: string, designId: string): boolean {
    const next = removeCollectionDesign(this.state.collections, collectionId, designId);
    if (!next) return false;
    this.set({ collections: next });
    return true;
  }
  /** Move a design out of one collection and to the end of another, keeping any other memberships. */
  moveDesignBetweenCollections(fromCollectionId: string, toCollectionId: string, designId: string): boolean {
    const next = moveDesignBetweenCollectionLists(this.state.collections, fromCollectionId, toCollectionId, designId);
    if (!next) return false;
    this.set({ collections: next });
    return true;
  }
  /** Move a collection to an absolute index (drag-and-drop order). */
  moveCollectionTo(id: string, toIndex: number): boolean {
    const next = moveCollectionToIndex(this.state.collections, id, toIndex);
    if (!next) return false;
    this.set({ collections: next });
    return true;
  }
  /** Move a design to an absolute index inside its collection (drag-and-drop order). */
  moveCollectionDesignTo(collectionId: string, designId: string, toIndex: number): boolean {
    const next = moveCollectionDesignToIndex(this.state.collections, collectionId, designId, toIndex);
    if (!next) return false;
    this.set({ collections: next });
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
    const next = reorderCollectionDesignByStep(this.state.collections, collectionId, designId, delta);
    if (!next) return false;
    this.set({ collections: next });
    return true;
  }

  /* ----- Reusable components ----- */

  getComponent(id: string | null | undefined): ReusableComponent | undefined {
    return this.state.components.find((c) => c.id === id);
  }

  /** Save elements from the canvas as a reusable component. Coordinates become relative to the component box. */
  saveComponent(name: string, elements: DesignElement[]): ReusableComponent | null {
    const component = buildUserComponent(name, elements);
    if (!component) return null;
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
    const result = applyMarketplacePackage(this.state, sourceId, catalogId, pkg, new Date().toISOString());
    if (!result.ok) return fail(result.error);
    this.set(result.patch);
    this.syncRuntimeRegistries();
    toast({ title: 'Installed', body: pkg.name, tone: 'success' });
    return { ok: true };
  }

  /** Remove an installed item and everything it added. */
  uninstallMarketplaceItem(installId: string): boolean {
    const rec = this.state.marketplace.installed.find((it) => it.installId === installId);
    if (!rec) return false;
    const patch = uninstallMarketplacePatch(this.state, installId);
    if (!patch) return false;
    this.set(patch);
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
