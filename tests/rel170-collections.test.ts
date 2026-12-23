import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/store/appStore';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() {
    return mem.size;
  },
} as Storage;

beforeEach(() => mem.clear());

async function freshStore(): Promise<AppStore> {
  const s = new AppStore();
  await s.init();
  return s;
}

describe('1.7.0 collections: drag-and-drop order and bulk actions', () => {
  it('moves collections and designs to an absolute position', async () => {
    const s = await freshStore();
    const a = s.createBlankDesign('Alpha')!;
    const b = s.createBlankDesign('Beta')!;
    const c = s.createBlankDesign('Gamma')!;
    const c1 = s.createCollection('One');
    const c2 = s.createCollection('Two');
    const c3 = s.createCollection('Three');
    // Drag Three to the top, then One to the bottom.
    expect(s.moveCollectionTo(c3.id, 0)).toBe(true);
    expect(s.state.collections.map((x) => x.name)).toEqual(['Three', 'One', 'Two']);
    expect(s.moveCollectionTo(c3.id, 2)).toBe(true);
    expect(s.state.collections.map((x) => x.name)).toEqual(['One', 'Two', 'Three']);
    expect(s.moveCollectionTo(c3.id, 2)).toBe(false);
    expect(s.moveCollectionTo('missing', 0)).toBe(false);

    s.addToCollection(c1.id, a.id);
    s.addToCollection(c1.id, b.id);
    s.addToCollection(c1.id, c.id);
    // Drag Gamma to the top of One.
    expect(s.moveCollectionDesignTo(c1.id, c.id, 0)).toBe(true);
    expect(s.state.collections.find((x) => x.id === c1.id)!.designIds).toEqual([c.id, a.id, b.id]);
    // Drag Gamma to the end.
    expect(s.moveCollectionDesignTo(c1.id, c.id, 2)).toBe(true);
    expect(s.state.collections.find((x) => x.id === c1.id)!.designIds).toEqual([a.id, b.id, c.id]);
    expect(s.moveCollectionDesignTo(c1.id, c.id, 2)).toBe(false);
  });

  it('adds and moves several selected designs into a collection in one change', async () => {
    const s = await freshStore();
    const a = s.createBlankDesign('Alpha')!;
    const b = s.createBlankDesign('Beta')!;
    const c = s.createBlankDesign('Gamma')!;
    const morning = s.createCollection('Morning');
    const night = s.createCollection('Night');
    s.addToCollection(morning.id, a.id);
    s.addToCollection(morning.id, b.id);
    // Add keeps existing memberships.
    expect(s.applyDesignsToCollection(night.id, [b.id, c.id], 'add')).toBe(2);
    expect(s.state.collections.find((x) => x.id === morning.id)!.designIds).toEqual([a.id, b.id]);
    expect(s.state.collections.find((x) => x.id === night.id)!.designIds).toEqual([b.id, c.id]);
    // Adding the same designs again changes nothing.
    expect(s.applyDesignsToCollection(night.id, [b.id, c.id], 'add')).toBe(0);
    // Move removes from every other collection and appends once to the target.
    expect(s.applyDesignsToCollection(night.id, [a.id, c.id, c.id], 'move')).toBe(1);
    expect(s.state.collections.find((x) => x.id === morning.id)!.designIds).toEqual([b.id]);
    expect(s.state.collections.find((x) => x.id === night.id)!.designIds).toEqual([b.id, c.id, a.id]);
    expect(s.applyDesignsToCollection('missing', [a.id], 'move')).toBe(0);
    // A stale selection that includes a deleted design is ignored instead of writing a dangling member.
    s.deleteDesign(b.id);
    expect(s.applyDesignsToCollection(night.id, [b.id, a.id], 'add')).toBe(0);
    expect(s.state.collections.flatMap((c) => c.designIds)).not.toContain(b.id);
  });

  it('cleans malformed saved collections on load instead of crashing the Library', async () => {
    const first = await freshStore();
    const d = first.createBlankDesign('Alpha')!;
    const raw = JSON.parse(JSON.stringify({
      version: 1,
      designs: [d],
      settings: first.state.settings,
      collections: [
        { id: 'c1', name: null, designIds: [d.id, d.id, 'ghost', 42] },
        { id: 'c1', name: 'Duplicate id', designIds: [d.id] },
        { id: 'c2', name: '  ', designIds: [d.id] },
        { id: 'c3', name: 'ALPHA', designIds: [] },
        { id: 'c4', name: 'alpha', designIds: [] },
      ],
    }));
    mem.set('fsc.state.v1', JSON.stringify(raw));
    const restored = await freshStore();
    expect(restored.state.collections.map((c) => ({ id: c.id, name: c.name, designIds: c.designIds }))).toEqual([
      { id: 'c1', name: 'Collection', designIds: [d.id] },
      { id: 'c2', name: 'Collection 2', designIds: [d.id] },
      { id: 'c3', name: 'ALPHA', designIds: [] },
      { id: 'c4', name: 'alpha 2', designIds: [] },
    ]);
    // Creating a collection with an ordinary name must not throw after the cleanup.
    expect(restored.createCollection('Fresh').name).toBe('Fresh');
  });
});
