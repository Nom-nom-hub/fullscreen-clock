import { useSyncExternalStore } from 'react';
import type { AspectClass, Design, DesignElement, ElementType } from '../schema/types';
import { createElement, newId } from '../schema/defaults';
import { inheritDesignHourCycles } from '../clock/hourCycle';

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

export interface EditorState {
  design: Design | null;
  sourceId: string | null;
  isBuiltin: boolean;
  selectedIds: string[];
  past: Design[];
  future: Design[];
  dirty: boolean;
  zoom: number; // 0 = fit to viewport
  preview: boolean;
  showGrid: boolean;
  snap: boolean;
  showSafe: boolean;
  /** Show the night dimming target effect over the canvas (preview only). */
  nightPreview: boolean;
  /** Shape preview in the Studio canvas and the class edited in Layout rules. */
  layoutClass: AspectClass;
  playKey: number;
  clipboard: DesignElement | null;
  guides: { v: number[]; h: number[] };
}

type Updater = (draft: Design) => Design;

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

class EditorStore {
  state: EditorState = {
    design: null,
    sourceId: null,
    isBuiltin: false,
    selectedIds: [],
    past: [],
    future: [],
    dirty: false,
    zoom: 0,
    preview: false,
    showGrid: false,
    snap: true,
    showSafe: true,
    nightPreview: false,
    layoutClass: 'wide',
    playKey: 0,
    clipboard: null,
    guides: { v: [], h: [] },
  };
  private listeners = new Set<() => void>();
  private lastPushAt = 0;
  private lastPushKey = '';

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.state;
  private set(patch: Partial<EditorState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((cb) => cb());
  }

  open(design: Design) {
    const d = clone(design);
    this.set({
      design: d,
      sourceId: design.id,
      isBuiltin: design.origin === 'builtin',
      selectedIds: [],
      past: [],
      future: [],
      dirty: false,
      preview: false,
      nightPreview: false,
      layoutClass: 'wide',
      playKey: this.state.playKey + 1,
      guides: { v: [], h: [] },
      zoom: 0,
      clipboard: null,
    });
  }

  close() {
    this.set({ design: null, sourceId: null, selectedIds: [], past: [], future: [], dirty: false });
  }

  /** Apply an immutable change to the draft and record history. */
  update(updater: Updater, opts: { history?: boolean; coalesceKey?: string } = {}) {
    const cur = this.state.design;
    if (!cur) return;
    const next = updater(cur);
    if (next === cur) return;
    const history = opts.history !== false;
    let past = this.state.past;
    let future = this.state.future;
    if (history) {
      const now = Date.now();
      const coalesced = opts.coalesceKey && opts.coalesceKey === this.lastPushKey && now - this.lastPushAt < 700 && past.length > 0;
      if (!coalesced) {
        past = [...past.slice(-79), cur];
        this.lastPushAt = now;
        this.lastPushKey = opts.coalesceKey ?? '';
      }
      future = [];
    }
    this.set({ design: next, past, future, dirty: true });
  }

  /** Push a snapshot taken before a transient interaction (drag/resize). */
  pushSnapshot(snapshot: Design) {
    this.set({ past: [...this.state.past.slice(-79), snapshot], future: [], dirty: true });
  }

  markDirty() {
    if (!this.state.dirty) this.set({ dirty: true });
  }

  markSaved(saved: Design, isNew = false) {
    void isNew;
    this.set({
      design: clone(saved),
      sourceId: saved.id,
      isBuiltin: false,
      dirty: false,
      past: [],
      future: [],
      selectedIds: [],
    });
  }

  undo() {
    const { past, design, future } = this.state;
    if (!past.length || !design) return;
    const prev = past[past.length - 1];
    this.set({ design: prev, past: past.slice(0, -1), future: [design, ...future].slice(0, 80), dirty: true, guides: { v: [], h: [] } });
  }

  redo() {
    const { past, design, future } = this.state;
    if (!future.length || !design) return;
    const next = future[0];
    this.set({ design: next, past: [...past, design], future: future.slice(1), dirty: true, guides: { v: [], h: [] } });
  }

  select(ids: string | string[] | null, additive = false) {
    if (ids === null) {
      this.set({ selectedIds: [] });
      return;
    }
    const list = Array.isArray(ids) ? ids : [ids];
    if (additive) {
      const set = new Set(this.state.selectedIds);
      list.forEach((id) => (set.has(id) ? set.delete(id) : set.add(id)));
      this.set({ selectedIds: Array.from(set) });
    } else this.set({ selectedIds: list });
  }

  selected(): DesignElement[] {
    const d = this.state.design;
    if (!d) return [];
    return d.elements.filter((e) => this.state.selectedIds.includes(e.id));
  }

  updateElement(id: string, updater: (el: DesignElement) => DesignElement, opts?: { history?: boolean; coalesceKey?: string }) {
    this.update(
      (d) => {
        const idx = d.elements.findIndex((e) => e.id === id);
        if (idx < 0) return d;
        const nextEl = updater(d.elements[idx]);
        if (nextEl === d.elements[idx]) return d;
        const elements = d.elements.slice();
        elements[idx] = nextEl;
        return { ...d, elements };
      },
      opts
    );
  }

  addElement(type: ElementType, config: Record<string, unknown> = {}, style: Record<string, unknown> = {}, partial: Partial<DesignElement> = {}): DesignElement | null {
    const d = this.state.design;
    if (!d) return null;
    const maxZ = d.elements.reduce((m, e) => Math.max(m, e.z), 0);
    const count = d.elements.length;
    const el = createElement(type, config, style, partial);
    el.id = newId('el');
    el.z = maxZ + 1;
    if (!partial.position) {
      // Cascade new elements a little so they do not stack invisibly.
      const off = (count % 6) * 26;
      el.position = { x: d.canvas.width / 2 + off, y: d.canvas.height / 2 + off };
    }
    this.update((draft) => ({ ...draft, elements: [...draft.elements, el] }));
    this.set({ selectedIds: [el.id] });
    return el;
  }

  deleteSelected() {
    const ids = this.state.selectedIds;
    if (!ids.length) return;
    this.update((d) => ({ ...d, elements: d.elements.filter((e) => !ids.includes(e.id) || e.locked) }));
    this.set({ selectedIds: [] });
  }

  duplicateSelected() {
    const sel = this.selected();
    if (!sel.length) return;
    const d = this.state.design;
    if (!d) return;
    let maxZ = d.elements.reduce((m, e) => Math.max(m, e.z), 0);
    const copies = sel.map((e) => {
      const c = clone(e);
      c.id = newId('el');
      c.z = ++maxZ;
      c.position = { x: e.position.x + 36, y: e.position.y + 36 };
      c.name = `${e.name} copy`;
      return c;
    });
    this.update((draft) => ({ ...draft, elements: [...draft.elements, ...copies] }));
    this.set({ selectedIds: copies.map((c) => c.id) });
  }

  copySelected() {
    const sel = this.selected();
    if (sel.length) this.set({ clipboard: clone(sel[0]) });
  }

  paste() {
    const clip = this.state.clipboard;
    const d = this.state.design;
    if (!clip || !d) return;
    const c = clone(clip);
    c.id = newId('el');
    c.z = d.elements.reduce((m, e) => Math.max(m, e.z), 0) + 1;
    c.position = { x: clip.position.x + 40, y: clip.position.y + 40 };
    this.update((draft) => ({ ...draft, elements: [...draft.elements, c] }));
    this.set({ selectedIds: [c.id], clipboard: { ...c, position: { x: c.position.x, y: c.position.y } } });
  }

  /** Layer order: higher z = in front. */
  moveLayer(id: string, dir: 'up' | 'down' | 'top' | 'bottom') {
    const d = this.state.design;
    if (!d) return;
    const sorted = [...d.elements].sort((a, b) => a.z - b.z);
    const idx = sorted.findIndex((e) => e.id === id);
    if (idx < 0) return;
    const [el] = sorted.splice(idx, 1);
    const target = dir === 'up' ? Math.min(sorted.length, idx + 1) : dir === 'down' ? Math.max(0, idx - 1) : dir === 'top' ? sorted.length : 0;
    sorted.splice(target, 0, el);
    const zById = new Map(sorted.map((e, i) => [e.id, i + 1]));
    this.update((draft) => ({ ...draft, elements: draft.elements.map((e) => ({ ...e, z: zById.get(e.id) ?? e.z })) }));
  }

  toggleLock(id: string) {
    this.updateElement(id, (e) => ({ ...e, locked: !e.locked }));
  }
  toggleVisible(id: string) {
    this.updateElement(id, (e) => ({ ...e, visible: !e.visible }));
  }

  alignSelected(mode: AlignMode) {
    const sel = this.selected().filter((e) => !e.locked);
    const d = this.state.design;
    if (!sel.length || !d) return;
    const W = d.canvas.width;
    const H = d.canvas.height;
    const xs = sel.map((e) => e.position.x);
    const ys = sel.map((e) => e.position.y);
    const minX = Math.min(...sel.map((e) => e.position.x - e.size.width / 2));
    const maxX = Math.max(...sel.map((e) => e.position.x + e.size.width / 2));
    const minY = Math.min(...sel.map((e) => e.position.y - e.size.height / 2));
    const maxY = Math.max(...sel.map((e) => e.position.y + e.size.height / 2));
    const map = new Map<string, { x: number; y: number }>();
    for (const e of sel) {
      let { x, y } = e.position;
      if (sel.length === 1) {
        if (mode === 'left') x = e.size.width / 2;
        if (mode === 'right') x = W - e.size.width / 2;
        if (mode === 'top') y = e.size.height / 2;
        if (mode === 'bottom') y = H - e.size.height / 2;
        if (mode === 'hcenter') x = W / 2;
        if (mode === 'vcenter') y = H / 2;
      } else {
        if (mode === 'left') x = minX + e.size.width / 2;
        if (mode === 'right') x = maxX - e.size.width / 2;
        if (mode === 'top') y = minY + e.size.height / 2;
        if (mode === 'bottom') y = maxY - e.size.height / 2;
        if (mode === 'hcenter') x = (minX + maxX) / 2;
        if (mode === 'vcenter') y = (minY + maxY) / 2;
      }
      map.set(e.id, { x: Math.round(x), y: Math.round(y) });
    }
    void xs;
    void ys;
    this.update((draft) => ({ ...draft, elements: draft.elements.map((e) => (map.has(e.id) ? { ...e, position: map.get(e.id)! } : e)) }));
  }

  distributeSelected(axis: 'h' | 'v') {
    const sel = this.selected().filter((e) => !e.locked);
    if (sel.length < 3) return;
    const key = axis === 'h' ? 'x' : 'y';
    const sorted = [...sel].sort((a, b) => a.position[key] - b.position[key]);
    const first = sorted[0].position[key];
    const last = sorted[sorted.length - 1].position[key];
    const step = (last - first) / (sorted.length - 1);
    const map = new Map<string, number>();
    sorted.forEach((e, i) => map.set(e.id, Math.round(first + step * i)));
    this.update((draft) => ({
      ...draft,
      elements: draft.elements.map((e) => (map.has(e.id) ? { ...e, position: { ...e.position, [key]: map.get(e.id)! } } : e)),
    }));
  }

  setZoom(z: number) {
    this.set({ zoom: z });
  }
  setLayoutClass(cls: AspectClass) {
    this.set({ layoutClass: cls });
  }
  setFlag(flag: 'preview' | 'showGrid' | 'snap' | 'showSafe' | 'nightPreview', value: boolean) {
    this.set({ [flag]: value } as unknown as Partial<EditorState>);
  }
  togglePreview() {
    const next = !this.state.preview;
    this.set({ preview: next, selectedIds: next ? [] : this.state.selectedIds, playKey: this.state.playKey + 1 });
  }
  replayAnimations() {
    this.set({ playKey: this.state.playKey + 1 });
  }
  setGuides(g: { v: number[]; h: number[] }) {
    this.set({ guides: g });
  }
  updateCanvas(patch: Partial<Design['canvas']>, opts?: { coalesceKey?: string }) {
    this.update((d) => ({ ...d, canvas: { ...d.canvas, ...patch } }), opts);
  }
  setBackground(patch: Partial<Design['canvas']['background']>, opts?: { coalesceKey?: string }) {
    this.update((d) => ({ ...d, canvas: { ...d.canvas, background: { ...d.canvas.background, ...patch } } }), opts);
  }
  setName(name: string) {
    this.update((d) => ({ ...d, name }), { coalesceKey: 'design-name' });
  }
  /** Make every clock element in the draft follow Settings → Time → Hour cycle. */
  useAppHourCycle() {
    this.update((d) => inheritDesignHourCycles(d), { coalesceKey: 'hour-cycle-app' });
  }
}

export const editorStore = new EditorStore();

export function useEditor(): EditorState {
  return useSyncExternalStore(editorStore.subscribe, editorStore.getSnapshot, editorStore.getSnapshot);
}
