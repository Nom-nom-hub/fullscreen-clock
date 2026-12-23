import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { createDesign } from '../src/schema/defaults';
import { exportDesigns, importDesignText } from '../src/schema/io';
import type { Design } from '../src/schema/types';
import { exportPortableBundle, exportPortableDesign, exportPortableDesigns, importPortableText, planPortableImport } from '../src/services/portable';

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

function named(s: AppStore, name: string): Design {
  const d = s.createBlankDesign(name)!;
  return d;
}

describe('1.6.0 collections: order, moving and sections data', () => {
  it('keeps the chosen collection order and design order, and moves designs between collections', async () => {
    const s = await freshStore();
    const a = named(s, 'Alpha');
    const b = named(s, 'Beta');
    const c = named(s, 'Gamma');
    const col1 = s.createCollection('Morning');
    const col2 = s.createCollection('Night');
    s.addToCollection(col1.id, a.id);
    s.addToCollection(col1.id, b.id);
    s.addToCollection(col2.id, c.id);
    expect(s.state.collections.map((x) => x.name)).toEqual(['Morning', 'Night']);
    expect(s.state.collections[0].designIds).toEqual([a.id, b.id]);

    // Reorder designs inside a collection.
    expect(s.reorderCollectionDesign(col1.id, b.id, -1)).toBe(true);
    expect(s.state.collections[0].designIds).toEqual([b.id, a.id]);
    expect(s.reorderCollectionDesign(col1.id, b.id, -1)).toBe(false);

    // Move a design from one collection to another: removed from the source, appended to the target.
    expect(s.moveDesignBetweenCollections(col1.id, col2.id, a.id)).toBe(true);
    expect(s.state.collections[0].designIds).toEqual([b.id]);
    expect(s.state.collections[1].designIds).toEqual([c.id, a.id]);
    expect(s.moveDesignBetweenCollections(col1.id, col2.id, a.id)).toBe(false);

    // Reorder collections themselves.
    expect(s.reorderCollection(col2.id, -1)).toBe(true);
    expect(s.state.collections.map((x) => x.name)).toEqual(['Night', 'Morning']);
    expect(s.reorderCollection(col2.id, -1)).toBe(false);

    // Rename rejects empty and duplicate names.
    expect(s.renameCollection(col2.id, '  ')).toBe(false);
    expect(s.renameCollection(col2.id, 'morning')).toBe(false);
    expect(s.renameCollection(col2.id, 'Evening')).toBe(true);
    expect(s.state.collections[0].name).toBe('Evening');

    // Duplicate collection names are not created twice.
    const same = s.createCollection('Evening');
    expect(same.id).toBe(col2.id);
    expect(s.state.collections).toHaveLength(2);

    // Removing and deleting a design keep collections clean.
    expect(s.removeFromCollection(col2.id, c.id)).toBe(true);
    expect(s.removeFromCollection(col2.id, c.id)).toBe(false);
    s.deleteDesign(a.id);
    expect(s.state.collections[0].designIds).toEqual([]);
    expect(s.state.collections[1].designIds).toEqual([b.id]);

    await s.persistNow();
    const reloaded = await freshStore();
    expect(reloaded.state.collections.map((x) => x.name)).toEqual(['Evening', 'Morning']);
    expect(reloaded.state.collections[0].designIds).toEqual([]);
  });
});

describe('1.6.0 collections on the portable design format', () => {
  it('exports only containing collections filtered to the chosen designs and preserves order on import', async () => {
    const s = await freshStore();
    const a = named(s, 'Alpha');
    const b = named(s, 'Beta');
    const c = named(s, 'Gamma');
    const col = s.createCollection('Evening');
    s.addToCollection(col.id, b.id);
    s.addToCollection(col.id, a.id);
    const other = s.createCollection('Only Gamma');
    s.addToCollection(other.id, c.id);

    const { text } = await exportPortableDesigns([a, b], s.state.collections);
    const parsed = JSON.parse(text);
    expect(parsed.kind).toBe('designs');
    expect(parsed.collections).toEqual([expect.objectContaining({ name: 'Evening', designIds: [b.id, a.id] })]);
    expect(parsed.collections).toHaveLength(1);

    const target = await freshStore();
    const plan = planPortableImport(text, target);
    expect(plan.collectionCount).toBe(1);
    const outcome = await importPortableText(text, target);
    expect(outcome.collections).toBe(1);
    const importedCol = target.state.collections.find((x) => x.name === 'Evening')!;
    const importedA = outcome.added.find((d) => d.name === 'Alpha')!;
    const importedB = outcome.added.find((d) => d.name === 'Beta')!;
    expect(importedCol.designIds).toEqual([importedB.id, importedA.id]);
  });

  it('includes collections for a single design export', async () => {
    const s = await freshStore();
    const a = named(s, 'Solo');
    const b = named(s, 'Other');
    const col = s.createCollection('Solo Shelf');
    s.addToCollection(col.id, a.id);
    s.addToCollection(col.id, b.id);
    const { text } = await exportPortableDesign(a, s.state.collections);
    const parsed = JSON.parse(text);
    expect(parsed.kind).toBe('design');
    expect(parsed.collections).toHaveLength(1);
    expect(parsed.collections[0].name).toBe('Solo Shelf');
    expect(parsed.collections[0].designIds).toHaveLength(1);
  });

  it('imports older files without collections cleanly', async () => {
    const target = await freshStore();
    const d = createDesign('Legacy Design');
    d.id = 'legacy-design';
    const legacy = JSON.parse(exportDesigns([d]));
    delete legacy.collections;
    const plan = planPortableImport(JSON.stringify(legacy), target);
    expect(plan.collectionCount).toBe(0);
    const outcome = await importPortableText(JSON.stringify(legacy), target);
    expect(outcome.added).toHaveLength(1);
    expect(target.state.collections).toHaveLength(0);
    // A raw design with no envelope works too.
    const raw = JSON.parse(JSON.stringify(d));
    const parsed = importDesignText(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.collections).toEqual([]);
  });

  it('merges collections with the same name on import without replacing existing members', async () => {
    const source = await freshStore();
    const a = named(source, 'Imported A');
    const b = named(source, 'Imported B');
    const col = source.createCollection('Evening');
    source.addToCollection(col.id, a.id);
    source.addToCollection(col.id, b.id);
    const { text } = await exportPortableDesigns([a, b], source.state.collections);

    const target = await freshStore();
    const existingDesign = named(target, 'Already Here');
    const existingCol = target.createCollection('Evening');
    target.addToCollection(existingCol.id, existingDesign.id);
    await importPortableText(text, target);
    const merged = target.state.collections.filter((x) => x.name === 'Evening');
    expect(merged).toHaveLength(1);
    expect(merged[0].designIds[0]).toBe(existingDesign.id);
    expect(merged[0].designIds).toHaveLength(3);
  });

  it('a replacement keeps the existing design id, collections, display assignment and saved windows', async () => {
    const s = await freshStore();
    const original = named(s, 'Shared Name');
    s.saveDesign({ ...original, elements: [] }, { silent: true });
    const col = s.createCollection('Desk');
    s.addToCollection(col.id, original.id);
    s.assignMonitor('primary', original.id);
    s.updateSettings({
      monitors: {
        ...s.state.settings.monitors,
        dayNight: {
          primary: { enabled: true, dayDesignId: original.id, nightDesignId: null, dayStart: '07:00', nightStart: '19:00' },
        },
      },
      windows: { ...s.state.settings.windows, saved: [{ id: 'win-1', designId: original.id, monitorKey: null, alwaysOnTop: false, clockTheme: 'auto' }] },
    });

    const incoming = createDesign('Shared Name');
    incoming.id = 'incoming-shared';
    incoming.origin = 'user';
    const exported = JSON.parse(exportDesigns([incoming], [], [{ name: 'Imported Desk', designIds: ['incoming-shared'] }]));
    const target = await freshStore();
    const targetDesign = named(target, 'Shared Name');
    target.saveDesign({ ...targetDesign, elements: [] }, { silent: true });
    const targetCol = target.createCollection('Desk');
    target.addToCollection(targetCol.id, targetDesign.id);
    target.assignMonitor('primary', targetDesign.id);
    target.updateSettings({
      monitors: {
        ...target.state.settings.monitors,
        dayNight: {
          primary: { enabled: true, dayDesignId: targetDesign.id, nightDesignId: null, dayStart: '07:00', nightStart: '19:00' },
        },
      },
      windows: { ...target.state.settings.windows, saved: [{ id: 'win-1', designId: targetDesign.id, monitorKey: null, alwaysOnTop: false, clockTheme: 'auto' }] },
    });

    const outcome = await importPortableText(JSON.stringify(exported), target, { choices: { 0: 'replace' } });
    expect(outcome.replaced).toHaveLength(1);
    expect(outcome.added).toHaveLength(0);
    const updated = target.getDesign(targetDesign.id)!;
    expect(updated.id).toBe(targetDesign.id);
    expect(updated.createdAt).toBe(targetDesign.createdAt);
    expect(outcome.replaced[0].id).toBe(targetDesign.id);
    expect(target.state.designs.filter((d) => d.name === 'Shared Name')).toHaveLength(1);
    expect(target.state.collections.find((c) => c.name === 'Desk')!.designIds).toEqual([targetDesign.id]);
    expect(target.state.collections.find((c) => c.name === 'Imported Desk')!.designIds).toEqual([targetDesign.id]);
    expect(target.state.settings.monitors.assignments.primary).toBe(targetDesign.id);
    expect(target.state.settings.monitors.dayNight.primary.dayDesignId).toBe(targetDesign.id);
    expect(target.state.settings.windows.saved[0].designId).toBe(targetDesign.id);
  });

  it('bundle export and import keep every collection name and preserve the chosen order', async () => {
    const s = await freshStore();
    const a = named(s, 'Bundle A');
    const b = named(s, 'Bundle B');
    const col = s.createCollection('Bundle Shelf');
    s.addToCollection(col.id, b.id);
    s.addToCollection(col.id, a.id);
    const { text } = await exportPortableBundle([a, b], { collections: s.state.collections, alarms: [] });
    const target = await freshStore();
    const outcome = await importPortableText(text, target);
    const importedCol = target.state.collections.find((c) => c.name === 'Bundle Shelf')!;
    const importedA = outcome.added.find((d) => d.name === 'Bundle A')!;
    const importedB = outcome.added.find((d) => d.name === 'Bundle B')!;
    expect(importedCol.designIds).toEqual([importedB.id, importedA.id]);
  });

  it('Library collection and saved-window flows keep existing membership and the chosen design', () => {
    const src = [readFileSync('src/library/Library.tsx', 'utf8'), readFileSync('src/library/DesignCard.tsx', 'utf8'), readFileSync('src/library/LibraryDialogs.tsx', 'utf8')].join('\n');
    // Creating from an existing collection name adds to it instead of toggling the design out.
    expect(src).toContain('appStore.addToCollection(c.id, collectionTarget.id)');
    expect(src).not.toContain('if (collectionTarget) appStore.toggleInCollection(c.id, collectionTarget.id)');
    expect(src).toContain("title: 'That name is already used'");
    // A saved window remembers the chosen design, not whichever period happened to be showing.
    expect(src).toContain('designId: d.id,');
  });

  it('rejects malformed collections before changing the library or storing videos', async () => {
    const target = await freshStore();
    const before = target.state.designs.length;
    const d = createDesign('Valid');
    d.id = 'valid-design';
    const bad = JSON.parse(exportDesigns([d]));
    bad.collections = [{ name: '', designIds: ['valid-design'] }];
    await expect(importPortableText(JSON.stringify(bad), target)).rejects.toThrow(/Collection 1 in this file is not valid/i);
    const bad2 = JSON.parse(exportDesigns([d]));
    bad2.collections = [{ name: 'Shelf', designIds: [123] }];
    await expect(importPortableText(JSON.stringify(bad2), target)).rejects.toThrow(/invalid design list/i);
    expect(target.state.designs).toHaveLength(before);
    expect(target.state.collections).toHaveLength(0);
  });
});
