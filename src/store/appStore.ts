import { useSyncExternalStore } from 'react';
import type { Alarm, Collection, Design, Settings } from '../schema/types';
import { SCHEMA_VERSION } from '../schema/types';
import { createAlarm, createDesign, defaultSettings, newId } from '../schema/defaults';
import { validateDesign } from '../schema/validate';
import { activeAdapter, type PersistedState } from '../storage/state';
import { BUILTIN_PRESETS } from '../presets';
import { toast } from '../services/notify';

export interface AppState {
  ready: boolean;
  designs: Design[]; // built-ins first, then user designs
  settings: Settings;
  alarms: Alarm[];
  collections: Collection[];
  favorites: string[];
  storageName: string;
}

function deepMerge<T>(base: T, patch: unknown): T {
  if (patch === null || patch === undefined) return base;
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return patch as T;
  if (typeof patch !== 'object' || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const cur = (base as Record<string, unknown>)[k];
    // Keyed maps (monitor assignments) must be replaced, not merged, so clearing an entry works.
    if (k === 'assignments' && v && typeof v === 'object' && !Array.isArray(v)) {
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

export class AppStore {
  state: AppState = {
    ready: false,
    designs: [],
    settings: defaultSettings(),
    alarms: [],
    collections: [],
    favorites: [],
    storageName: activeAdapter().name,
  };
  private listeners = new Set<() => void>();
  private saveTimer: number | null = null;

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.state;
  private set(patch: Partial<AppState>, persist = true) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((cb) => cb());
    if (persist) this.schedulePersist();
  }

  private schedulePersist() {
    if (typeof window === 'undefined') return;
    if (this.saveTimer) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => void this.persistNow(), 250);
  }

  async persistNow() {
    const s = this.state;
    const payload: PersistedState = {
      version: 1,
      designs: s.designs.filter((d) => d.origin !== 'builtin'),
      settings: s.settings,
      alarms: s.alarms,
      collections: s.collections,
      favorites: s.favorites,
    };
    try {
      await activeAdapter().save(payload);
    } catch {
      toast({ title: 'Could not save changes', body: 'Local storage is full or unavailable. Export a backup first.', tone: 'error' });
    }
  }

  async init() {
    const builtins = cloneBuiltins();
    const defaults = defaultSettings();
    let loaded: PersistedState | null = null;
    try {
      loaded = await activeAdapter().load();
    } catch (e) {
      console.warn('State load failed', e);
    }
    if (!loaded) {
      this.state = { ready: true, designs: builtins, settings: defaults, alarms: [], collections: [], favorites: [], storageName: activeAdapter().name };
      this.listeners.forEach((cb) => cb());
      return;
    }
    const userDesigns: Design[] = [];
    for (const raw of Array.isArray(loaded.designs) ? loaded.designs : []) {
      const res = validateDesign(raw);
      if (res.ok && res.design && res.design.origin !== 'builtin') {
        res.design.origin = raw.origin === 'imported' ? 'imported' : 'user';
        userDesigns.push(res.design);
      }
    }
    // migrate stored settings shape into current defaults
    const settings = deepMerge(defaults, { ...loaded.settings, time: { ...defaults.time, ...(loaded.settings as Settings | undefined)?.time } });
    if (!Array.isArray(settings.shortcuts) || settings.shortcuts.length === 0) settings.shortcuts = defaults.shortcuts;
    if (!['dark', 'light'].includes(settings.theme)) settings.theme = 'dark';
    if (!['auto', 'dark', 'light'].includes(settings.clockTheme)) settings.clockTheme = defaults.clockTheme;
    if (!settings.fullscreen) settings.fullscreen = defaults.fullscreen;
    const ids = new Set([...builtins, ...userDesigns].map((d) => d.id));
    const favorites = (Array.isArray(loaded.favorites) ? loaded.favorites : []).filter((id) => ids.has(id));
    const alarms = (Array.isArray(loaded.alarms) ? loaded.alarms : []).filter((a) => a && typeof a.id === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time));
    const collections = (Array.isArray(loaded.collections) ? loaded.collections : []).filter((c) => c && typeof c.id === 'string' && Array.isArray(c.designIds));
    this.state = {
      ready: true,
      designs: [...builtins, ...userDesigns],
      settings,
      alarms: alarms.map((a) => ({ ...a, days: Array.isArray(a.days) ? a.days : [] })),
      collections,
      favorites,
      storageName: activeAdapter().name,
    };
    this.listeners.forEach((cb) => cb());
  }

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
