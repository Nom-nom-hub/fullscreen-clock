import { beforeEach, describe, expect, it } from 'vitest';
import { editorStore } from '../src/store/editorStore';
import { BUILTIN_PRESETS } from '../src/presets';
import { createDesign } from '../src/schema/defaults';
import { guardOpenDesign, planOpenDesign } from '../src/services/openDesign';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const d = () => editorStore.state.design!;

beforeEach(() => {
  editorStore.open(createDesign('Test Design'));
});

describe('opening a design', () => {
  it('clones built-ins so the preset is never edited in place', () => {
    const preset = BUILTIN_PRESETS[0];
    const before = JSON.stringify(preset);
    editorStore.open(preset);
    expect(editorStore.state.isBuiltin).toBe(true);
    expect(editorStore.state.sourceId).toBe(preset.id);
    editorStore.updateElement(d().elements[0].id, (e) => ({ ...e, name: 'Changed' }));
    expect(JSON.stringify(preset)).toBe(before);
    expect(d().elements[0].name).toBe('Changed');
  });

  it('starts clean with no history', () => {
    expect(editorStore.state.dirty).toBe(false);
    expect(editorStore.state.past).toEqual([]);
    expect(editorStore.state.future).toEqual([]);
    expect(editorStore.state.selectedIds).toEqual([]);
  });
});

describe('adding and selecting elements', () => {
  it('adds elements on top of the stack and selects them', () => {
    const el = editorStore.addElement('digital-clock')!;
    expect(d().elements).toHaveLength(1);
    expect(editorStore.state.selectedIds).toEqual([el.id]);
    expect(el.position).toEqual({ x: 960, y: 540 });
    expect(el.z).toBe(1);
    const el2 = editorStore.addElement('text')!;
    expect(el2.z).toBe(2);
    expect(el2.position).toEqual({ x: 986, y: 566 });
    expect(editorStore.state.dirty).toBe(true);
  });

  it('adds every element type in the registry without errors', () => {
    const types = ['digital-clock', 'analog-clock', 'flip-clock', 'binary-clock', 'word-clock', 'date', 'timezone-label', 'city-label', 'utc-offset', 'timezone-clock', 'progress', 'stopwatch', 'countdown', 'pomodoro', 'weather', 'text', 'divider', 'shape'] as const;
    types.forEach((t) => editorStore.addElement(t));
    expect(d().elements).toHaveLength(types.length);
    expect(new Set(d().elements.map((e) => e.id)).size).toBe(types.length);
    expect(new Set(d().elements.map((e) => e.z)).size).toBe(types.length);
  });

  it('supports single, additive and cleared selection', () => {
    const a = editorStore.addElement('text')!;
    const b = editorStore.addElement('text')!;
    editorStore.select(a.id);
    expect(editorStore.state.selectedIds).toEqual([a.id]);
    editorStore.select(b.id, true);
    expect(editorStore.state.selectedIds.sort()).toEqual([a.id, b.id].sort());
    editorStore.select(a.id, true);
    expect(editorStore.state.selectedIds).toEqual([b.id]);
    editorStore.select(null);
    expect(editorStore.state.selectedIds).toEqual([]);
  });
});

describe('editing and undo/redo', () => {
  it('records one history entry per commit', () => {
    const el = editorStore.addElement('text')!;
    const base = editorStore.state.past.length;
    editorStore.updateElement(el.id, (e) => ({ ...e, position: { x: 100, y: 100 } }));
    editorStore.updateElement(el.id, (e) => ({ ...e, position: { x: 200, y: 200 } }));
    expect(editorStore.state.past.length).toBe(base + 2);
    editorStore.undo();
    expect(d().elements[0].position).toEqual({ x: 100, y: 100 });
    editorStore.undo();
    expect(d().elements[0].position).toEqual({ x: 960, y: 540 });
    editorStore.redo();
    expect(d().elements[0].position).toEqual({ x: 100, y: 100 });
    editorStore.redo();
    expect(d().elements[0].position).toEqual({ x: 200, y: 200 });
    editorStore.redo(); // nothing left
    expect(d().elements[0].position).toEqual({ x: 200, y: 200 });
  });

  it('coalesces rapid text edits into one history entry', () => {
    const before = editorStore.state.past.length;
    editorStore.setName('A');
    editorStore.setName('AB');
    editorStore.setName('ABC');
    expect(d().name).toBe('ABC');
    expect(editorStore.state.past.length).toBe(before + 1);
    editorStore.undo();
    expect(d().name).toBe('Test Design');
  });

  it('a new edit clears the redo stack', () => {
    const el = editorStore.addElement('text')!;
    editorStore.updateElement(el.id, (e) => ({ ...e, position: { x: 10, y: 10 } }));
    editorStore.undo();
    expect(editorStore.state.future.length).toBe(1);
    editorStore.updateElement(el.id, (e) => ({ ...e, position: { x: 20, y: 20 } }));
    expect(editorStore.state.future.length).toBe(0);
  });

  it('treats a drag as one undo step (snapshot before, live updates without history)', () => {
    const el = editorStore.addElement('text')!;
    const snapshot = clone(d());
    for (let i = 1; i <= 10; i++) editorStore.updateElement(el.id, (e) => ({ ...e, position: { x: 960 + i * 10, y: 540 + i * 5 } }), { history: false });
    editorStore.pushSnapshot(snapshot);
    expect(d().elements[0].position).toEqual({ x: 1060, y: 590 });
    editorStore.undo();
    expect(d().elements[0].position).toEqual({ x: 960, y: 540 }); // state right after add
    editorStore.redo();
    expect(d().elements[0].position).toEqual({ x: 1060, y: 590 });
  });

  it('updates canvas and background', () => {
    editorStore.updateCanvas({ width: 2560, height: 1440 });
    expect(d().canvas.width).toBe(2560);
    editorStore.setBackground({ type: 'gradient' });
    expect(d().canvas.background.type).toBe('gradient');
    expect(d().canvas.background.gradient.stops.length).toBeGreaterThanOrEqual(2);
  });
});

describe('copy, paste, duplicate and delete', () => {
  it('duplicates with a new id and offset', () => {
    const el = editorStore.addElement('analog-clock')!;
    editorStore.duplicateSelected();
    expect(d().elements).toHaveLength(2);
    const copy = d().elements[1];
    expect(copy.id).not.toBe(el.id);
    expect(copy.position).toEqual({ x: el.position.x + 36, y: el.position.y + 36 });
    expect(copy.name).toContain('copy');
    expect(editorStore.state.selectedIds).toEqual([copy.id]);
  });

  it('copies and pastes repeatedly with cascading offsets', () => {
    const el = editorStore.addElement('flip-clock')!;
    editorStore.copySelected();
    editorStore.paste();
    editorStore.paste();
    expect(d().elements).toHaveLength(3);
    expect(d().elements[1].position).toEqual({ x: el.position.x + 40, y: el.position.y + 40 });
    expect(d().elements[2].position).toEqual({ x: el.position.x + 80, y: el.position.y + 80 });
    expect(new Set(d().elements.map((e) => e.id)).size).toBe(3);
    expect(d().elements[2].z).toBeGreaterThan(d().elements[1].z);
  });

  it('pasting without a clipboard does nothing', () => {
    editorStore.paste();
    expect(d().elements).toHaveLength(0);
    expect(editorStore.state.past).toHaveLength(0);
  });

  it('deletes selected elements but never locked ones', () => {
    const a = editorStore.addElement('text')!;
    const b = editorStore.addElement('text')!;
    editorStore.select([a.id, b.id]);
    editorStore.toggleLock(a.id);
    editorStore.deleteSelected();
    expect(d().elements.map((e) => e.id)).toEqual([a.id]);
    editorStore.undo();
    expect(d().elements).toHaveLength(2);
  });

  it('toggles visibility', () => {
    const el = editorStore.addElement('text')!;
    editorStore.toggleVisible(el.id);
    expect(d().elements[0].visible).toBe(false);
  });
});

describe('layers', () => {
  const setup = () => {
    const a = editorStore.addElement('text', { text: 'A' })!;
    const b = editorStore.addElement('text', { text: 'B' })!;
    const c = editorStore.addElement('text', { text: 'C' })!;
    return { a, b, c };
  };
  const order = () => [...d().elements].sort((x, y) => x.z - y.z).map((e) => e.config.text);

  it('keeps z unique after every layer move', () => {
    const { a } = setup();
    expect(order()).toEqual(['A', 'B', 'C']);
    editorStore.moveLayer(a.id, 'up');
    expect(order()).toEqual(['B', 'A', 'C']);
    editorStore.moveLayer(a.id, 'top');
    expect(order()).toEqual(['B', 'C', 'A']);
    editorStore.moveLayer(a.id, 'bottom');
    expect(order()).toEqual(['A', 'B', 'C']);
    editorStore.moveLayer(a.id, 'down'); // already at the bottom
    expect(order()).toEqual(['A', 'B', 'C']);
  });

  it('moving beyond the ends is safe', () => {
    const { c } = setup();
    editorStore.moveLayer(c.id, 'up');
    editorStore.moveLayer(c.id, 'top');
    expect(order()).toEqual(['A', 'B', 'C']);
  });
});

describe('alignment and distribution', () => {
  it('aligns a single element to the canvas', () => {
    const el = editorStore.addElement('digital-clock')!; // 760 x 190
    editorStore.select(el.id);
    editorStore.alignSelected('left');
    expect(d().elements[0].position.x).toBe(380);
    editorStore.alignSelected('right');
    expect(d().elements[0].position.x).toBe(1920 - 380);
    editorStore.alignSelected('top');
    expect(d().elements[0].position.y).toBe(95);
    editorStore.alignSelected('bottom');
    expect(d().elements[0].position.y).toBe(1080 - 95);
    editorStore.alignSelected('hcenter');
    editorStore.alignSelected('vcenter');
    expect(d().elements[0].position).toEqual({ x: 960, y: 540 });
  });

  it('aligns multiple elements to their combined bounds', () => {
    const a = editorStore.addElement('text', {}, {}, { position: { x: 300, y: 200 }, size: { width: 100, height: 40 } })!;
    const b = editorStore.addElement('text', {}, {}, { position: { x: 700, y: 400 }, size: { width: 100, height: 40 } })!;
    editorStore.select([a.id, b.id]);
    editorStore.alignSelected('left');
    expect(d().elements.map((e) => e.position.x)).toEqual([300, 300]); // shared left edge at x=250
    editorStore.updateElement(a.id, (e) => ({ ...e, position: { x: 300, y: 200 } }));
    editorStore.updateElement(b.id, (e) => ({ ...e, position: { x: 700, y: 400 } }));
    editorStore.select([a.id, b.id]);
    editorStore.alignSelected('hcenter');
    expect(d().elements.map((e) => e.position.x)).toEqual([500, 500]); // shared centre of 250..750
    editorStore.alignSelected('top');
    expect(d().elements.map((e) => e.position.y)).toEqual([200, 200]); // shared top edge at y=180
  });

  it('ignores locked elements when aligning', () => {
    const a = editorStore.addElement('text', {}, {}, { position: { x: 300, y: 200 } })!;
    editorStore.addElement('text', {}, {}, { position: { x: 700, y: 400 } });
    editorStore.select([a.id]);
    editorStore.toggleLock(a.id);
    editorStore.alignSelected('left');
    expect(d().elements[0].position.x).toBe(300);
  });

  it('distributes three or more elements evenly', () => {
    const a = editorStore.addElement('text', {}, {}, { position: { x: 100, y: 10 } })!;
    const b = editorStore.addElement('text', {}, {}, { position: { x: 400, y: 20 } })!;
    const c = editorStore.addElement('text', {}, {}, { position: { x: 1000, y: 30 } })!;
    editorStore.select([c.id, a.id, b.id]);
    editorStore.distributeSelected('h');
    expect(d().elements.map((e) => e.position.x)).toEqual([100, 550, 1000]);
    editorStore.distributeSelected('v');
    expect(d().elements.map((e) => e.position.y)).toEqual([10, 20, 30]);
  });

  it('needs at least three elements to distribute', () => {
    const a = editorStore.addElement('text', {}, {}, { position: { x: 100, y: 10 } })!;
    const b = editorStore.addElement('text', {}, {}, { position: { x: 500, y: 20 } })!;
    editorStore.select([a.id, b.id]);
    editorStore.distributeSelected('h');
    expect(d().elements.map((e) => e.position.x)).toEqual([100, 500]);
  });
});

describe('preview and saving', () => {
  it('toggles preview without losing the design and bumps the replay key', () => {
    const el = editorStore.addElement('text')!;
    editorStore.select(el.id);
    const key = editorStore.state.playKey;
    editorStore.togglePreview();
    expect(editorStore.state.preview).toBe(true);
    expect(editorStore.state.selectedIds).toEqual([]);
    expect(editorStore.state.playKey).toBe(key + 1);
    editorStore.togglePreview();
    expect(editorStore.state.preview).toBe(false);
    editorStore.replayAnimations();
    expect(editorStore.state.playKey).toBe(key + 3);
  });

  it('markSaved makes a built-in draft a saved user copy', () => {
    editorStore.open(BUILTIN_PRESETS[0]);
    editorStore.addElement('text');
    expect(editorStore.state.dirty).toBe(true);
    const saved = { ...clone(d()), id: 'design-saved-1', origin: 'user' as const };
    editorStore.markSaved(saved);
    expect(editorStore.state.dirty).toBe(false);
    expect(editorStore.state.isBuiltin).toBe(false);
    expect(editorStore.state.sourceId).toBe('design-saved-1');
    expect(editorStore.state.past).toEqual([]);
    expect(d().id).toBe('design-saved-1');
  });

  it('close clears the draft', () => {
    editorStore.addElement('text');
    editorStore.close();
    expect(editorStore.state.design).toBeNull();
    expect(editorStore.state.past).toEqual([]);
    expect(editorStore.state.dirty).toBe(false);
  });
});

describe('opening the clock design in Studio never discards a dirty draft (PR #6)', () => {
  it('runs the plan through the same guard App uses, keeping same-design drafts and confirming different ones', () => {
    editorStore.open(createDesign('Draft'));
    const draft = editorStore.state.design!;
    const id = draft.id;
    expect(planOpenDesign(editorStore.state, id)).toBe('open');
    editorStore.addElement('text');
    const dirtyDraft = editorStore.state.design;
    expect(editorStore.state.dirty).toBe(true);

    const opened: unknown[] = [];
    let kept = 0;
    let confirmRun: (() => void) | null = null;
    // Same source id: keep the draft instead of replacing it with the saved copy.
    expect(planOpenDesign(editorStore.state, id)).toBe('keep-draft');
    const same = guardOpenDesign(editorStore.state, id, draft, {
      open: (design) => opened.push(design),
      keepDraft: () => {
        kept += 1;
      },
      confirm: () => {
        throw new Error('same-design draft must not ask to replace itself');
      },
    });
    expect(same).toBe('kept-draft');
    expect(kept).toBe(1);
    expect(opened).toHaveLength(0);
    expect(editorStore.state.design).toBe(dirtyDraft);
    expect(editorStore.state.design!.elements.length).toBe(draft.elements.length + 1);

    // Different design: ask first and do not open until the user confirms.
    expect(planOpenDesign(editorStore.state, 'other-design')).toBe('confirm');
    const other = { ...createDesign('Other'), id: 'other-design' };
    const different = guardOpenDesign(editorStore.state, other.id, other, {
      open: (design) => opened.push(design),
      confirm: (_design, openAfterConfirm) => {
        confirmRun = openAfterConfirm;
      },
    });
    expect(different).toBe('confirm');
    expect(opened).toHaveLength(0);
    expect(editorStore.state.design).toBe(dirtyDraft);
    expect(confirmRun).not.toBeNull();
    // Cancel leaves the dirty draft untouched; confirming opens the other design.
    expect(editorStore.state.design).toBe(dirtyDraft);
    confirmRun!();
    expect(opened).toHaveLength(1);
    expect((opened[0] as { id: string }).id).toBe('other-design');

    editorStore.open(draft);
    editorStore.markSaved({ ...draft, updatedAt: '2026-12-22T00:00:00Z' });
    expect(editorStore.state.dirty).toBe(false);
    expect(planOpenDesign(editorStore.state, id)).toBe('open');
    const clean = guardOpenDesign(editorStore.state, id, draft, {
      open: (design) => opened.push(design),
      confirm: () => {
        throw new Error('clean editor must open directly');
      },
    });
    expect(clean).toBe('opened');
    expect(opened).toHaveLength(2);
  });
});
