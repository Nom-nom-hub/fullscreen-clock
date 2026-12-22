import { useSyncExternalStore } from 'react';
import type { Alarm, BackupMeta, BackupReason, Collection, Design, DesignVersion, Settings } from '../schema/types';
import { SCHEMA_VERSION } from '../schema/types';
import { createAlarm, createDesign, defaultSettings, newId } from '../schema/defaults';
import { validateDesign } from '../schema/validate';
import { activeAdapter, type PersistedState } from '../storage/state';
import { BUILTIN_PRESETS } from '../presets';
import { toast } from '../services/notify';
import { isPersistedStateShaped, shouldAutoBackup } from '../services/backups';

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
    if ((k === 'assignments' || k === 'overrides') && v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = { ...(v as Record<string, unknown>) };
    } else if (cur && typeof cur === 'object' && !Array.isArray(cur) && v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = deepMerge(cur, v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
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
  };
  private listeners = new Set<() => void>();
  private saveTimer: number | null = null;
  private dirtySinceBackup = false;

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

  /** Same shape that is written to storage (also used for backups). */
  private buildPersisted(): PersistedState {
    const s = this.state;
    return {
      version: 1,
      designs: s.designs.filter((d) => d.origin !== 'builtin'),
      settings: s.settings,
      alarms: s.alarms,
      collections: s.collections,
      favorites: s.favorites,
      history: s.history,
      lastBackupAt: s.lastBackupAt,
    };
  }

  async persistNow() {
    try {
      await activeAdapter().save(this.buildPersisted());
    } catch {
      toast({ title: 'Could not save changes', body: 'Local storage is full or unavailable. Export a backup first.', tone: 'error' });
    }
  }

  /** Merge stored settings into current defaults and drop invalid values. */
  private buildSettings(raw: unknown): Settings {
    const defaults = defaultSettings();
    const loaded = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Partial<Settings>) : {};
    const settings = deepMerge(defaults, { ...loaded, time: { ...defaults.time, ...loaded.time } });
    if (!Array.isArray(settings.shortcuts) || settings.shortcuts.length === 0) settings.shortcuts = defaults.shortcuts;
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
    const userDesigns: Design[] = [];
    for (const raw of Array.isArray(loaded.designs) ? loaded.designs : []) {
      const res = validateDesign(raw);
      if (res.ok && res.design && res.design.origin !== 'builtin') {
        res.design.origin = raw.origin === 'imported' ? 'imported' : 'user';
        userDesigns.push(res.design);
      }
    }
    const settings = this.buildSettings(loaded.settings);
    const ids = new Set([...builtins, ...userDesigns].map((d) => d.id));
    const favorites = (Array.isArray(loaded.favorites) ? loaded.favorites : []).filter((id) => ids.has(id));
    const alarms = (Array.isArray(loaded.alarms) ? loaded.alarms : []).filter((a) => a && typeof a.id === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time));
    const collections = (Array.isArray(loaded.collections) ? loaded.collections : []).filter((c) => c && typeof c.id === 'string' && Array.isArray(c.designIds));
    return {
      designs: [...builtins, ...userDesigns],
      settings,
      alarms: alarms.map((a) => ({ ...a, days: Array.isArray(a.days) ? a.days : [] })),
      collections,
      favorites,
      history: sanitiseHistory(loaded.history),
      lastBackupAt: typeof loaded.lastBackupAt === 'number' && Number.isFinite(loaded.lastBackupAt) ? loaded.lastBackupAt : null,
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
      };
      this.listeners.forEach((cb) => cb());
      return;
    }
    const fromLoaded = this.stateFromPersisted(loaded, builtins);
    if (recovered && fromLoaded.lastBackupAt === null) fromLoaded.lastBackupAt = Date.now();
    this.state = {
      ready: true,
      ...fromLoaded,
      storageName: adapter.name,
      recoveredFromBackup: recovered,
    };
    this.dirtySinceBackup = false;
    if (recovered) {
      toast({ title: 'Recovered from backup', body: 'The saved state was unreadable. The newest backup was restored.', tone: 'warn' });
    }
    this.listeners.forEach((cb) => cb());
    if (recovered) void this.persistNow();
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

  async listBackups(): Promise<BackupMeta[]> {
    try {
      return await activeAdapter().listBackups();
    } catch (e) {
      console.warn('listBackups failed', e);
      return [];
    }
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
  async restoreBackup(id: string): Promise<boolean> {
    const adapter = activeAdapter();
    try {
      await this.createBackup('pre-restore', { silent: true });
      const payload = await adapter.readBackup(id);
      if (!payload || !isPersistedStateShaped(payload)) {
        toast({ title: 'Could not restore backup', body: 'The backup file is unreadable.', tone: 'error' });
        return false;
      }
      const builtins = cloneBuiltins();
      const restored = this.stateFromPersisted(payload, builtins);
      if (restored.lastBackupAt === null) restored.lastBackupAt = Date.now();
      this.state = { ...this.state, ...restored, recoveredFromBackup: false };
      this.dirtySinceBackup = false;
      this.listeners.forEach((cb) => cb());
      await this.persistNow();
      toast({ title: 'Backup restored', body: `${restored.designs.length - builtins.length} of your designs restored.`, tone: 'success' });
      return true;
    } catch (e) {
      console.warn('restoreBackup failed', e);
      toast({ title: 'Could not restore backup', body: 'Try again or export the state first.', tone: 'error' });
      return false;
    }
  }

  async deleteBackup(id: string): Promise<void> {
    try {
      await activeAdapter().deleteBackup(id);
    } catch (e) {
      console.warn('deleteBackup failed', e);
    }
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

  /** Save a draft. Built-ins are never overwritten: saving one creates a new user design. */
  saveDesign(draft: Design, opts: { asNew?: boolean; silent?: boolean } = {}): Design {
    const now = new Date().toISOString();
    const existing = this.getDesign(draft.id);
    const mustCreate = opts.asNew || !existing || existing.origin === 'builtin';
    if (mustCreate) {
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
      settings: { ...this.state.settings, monitors: { ...this.state.settings.monitors, assignments } },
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

  createBlankDesign(name = 'Untitled Design'): Design {
    const d = createDesign(uniqueName(name, this.state.designs));
    this.set({ designs: [...this.state.designs, d] });
    return d;
  }

  /** Import validated designs. Collisions get new ids; built-ins are never replaced. */
  importDesigns(designs: Design[], asBundle = false): Design[] {
    void asBundle;
    const existing = this.state.designs;
    const builtinIds = new Set(existing.filter((d) => d.origin === 'builtin').map((d) => d.id));
    const usedIds = new Set(existing.map((d) => d.id));
    const added: Design[] = [];
    const now = new Date().toISOString();
    for (const raw of designs) {
      const d: Design = JSON.parse(JSON.stringify(raw));
      if (usedIds.has(d.id) || builtinIds.has(d.id)) d.id = newId('design');
      usedIds.add(d.id);
      d.origin = 'imported';
      d.presetKey = undefined;
      d.name = uniqueName(d.name || 'Imported Design', [...existing, ...added]);
      d.updatedAt = now;
      added.push(d);
    }
    this.set({ designs: [...existing, ...added] });
    return added;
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
    const c: Collection = { id: newId('col'), name: name.trim().slice(0, 60) || 'Collection', designIds: [], createdAt: new Date().toISOString() };
    this.set({ collections: [...this.state.collections, c] });
    return c;
  }
  deleteCollection(id: string) {
    this.set({ collections: this.state.collections.filter((c) => c.id !== id) });
  }
  toggleInCollection(collectionId: string, designId: string) {
    this.set({
      collections: this.state.collections.map((c) =>
        c.id === collectionId ? { ...c, designIds: c.designIds.includes(designId) ? c.designIds.filter((x) => x !== designId) : [...c.designIds, designId] } : c
      ),
    });
  }
}

export const appStore = new AppStore();

export function useApp(): AppState {
  return useSyncExternalStore(appStore.subscribe, appStore.getSnapshot, appStore.getSnapshot);
}
