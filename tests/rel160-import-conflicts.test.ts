import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { BUILTIN_PRESETS } from '../src/presets';
import { createDesign } from '../src/schema/defaults';
import { exportDesigns } from '../src/schema/io';
import { MAX_LIBRARY_DESIGNS } from '../src/schema/portable';
import type { Design } from '../src/schema/types';
import { importPlanCounts, importPortableText, planPortableImport } from '../src/services/portable';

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

function design(name: string, id: string, extraElements = 1): Design {
  const d = createDesign(name);
  d.id = id;
  d.origin = 'user';
  if (extraElements === 0) d.elements = [];
  return d;
}

describe('1.6.0 import conflicts: replace, keep both, skip with counts', () => {
  it('plans conflicts by name and shows the counts for each choice', async () => {
    const target = await freshStore();
    target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true });
    const file = exportDesigns([design('Alpha', 'in-a'), design('Beta', 'in-b'), design('Gamma', 'in-c')]);
    const plan = planPortableImport(file, target);
    expect(plan.items.map((x) => ({ name: x.name, duplicate: x.duplicate, replaceable: x.replaceable }))).toEqual([
      { name: 'Alpha', duplicate: true, replaceable: true },
      { name: 'Beta', duplicate: false, replaceable: false },
      { name: 'Gamma', duplicate: false, replaceable: false },
    ]);
    expect(plan.newCount).toBe(2);
    expect(plan.duplicateCount).toBe(1);
    expect(importPlanCounts(plan, {})).toEqual({ new: 2, replace: 0, keepBoth: 1, skip: 0, total: 3 });
    expect(importPlanCounts(plan, { 0: 'replace' })).toEqual({ new: 2, replace: 1, keepBoth: 0, skip: 0, total: 3 });
    expect(importPlanCounts(plan, { 0: 'skip' })).toEqual({ new: 2, replace: 0, keepBoth: 0, skip: 1, total: 3 });
  });

  it('treats a built-in preset name as a conflict that can only be kept or skipped', async () => {
    const target = await freshStore();
    const preset = BUILTIN_PRESETS[0];
    const file = exportDesigns([design(preset.name, 'incoming-preset-name')]);
    const plan = planPortableImport(file, target);
    expect(plan.items[0]).toMatchObject({ duplicate: true, replaceable: false, existingId: preset.id });
    expect(importPlanCounts(plan, { 0: 'replace' })).toEqual({ new: 0, replace: 0, keepBoth: 1, skip: 0, total: 1 });
    const before = JSON.stringify(target.getDesign(preset.id));
    const outcome = await importPortableText(file, target, { choices: { 0: 'replace' } });
    expect(outcome.replaced).toHaveLength(0);
    expect(outcome.added).toHaveLength(1);
    expect(outcome.added[0].name).toBe(`${preset.name} 2`);
    expect(JSON.stringify(target.getDesign(preset.id))).toBe(before);
  });

  it('applies replace, keep both and skip together in one set and stores the right counts', async () => {
    const target = await freshStore();
    const existingA = target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true })!;
    target.saveDesign(design('Beta', 'existing-beta'), { silent: true });
    const file = exportDesigns([design('Alpha', 'in-a'), design('Beta', 'in-b'), design('Gamma', 'in-c'), design('Alpha Two', 'in-d')]);
    const plan = planPortableImport(file, target);
    expect(plan.items.map((x) => x.duplicate)).toEqual([true, true, false, false]);
    const outcome = await importPortableText(file, target, { choices: { 0: 'replace', 1: 'skip' } });
    expect(outcome.replaced.map((d) => d.id)).toEqual([existingA.id]);
    expect(outcome.added.map((d) => d.name).sort()).toEqual(['Alpha Two', 'Gamma']);
    expect(outcome.skipped).toBe(1);
    expect(outcome.importedCount).toBe(3);
    expect(target.getDesign(existingA.id)!.name).toBe('Alpha');
    expect(target.state.designs.filter((d) => d.name === 'Beta')).toHaveLength(1);
    expect(target.state.designs.filter((d) => d.name === 'Gamma')).toHaveLength(1);
  });

  it('keeps both with a unique name when Keep both is chosen', async () => {
    const target = await freshStore();
    const existing = target.saveDesign(design('Same Name', 'existing-same'), { silent: true })!;
    const file = exportDesigns([design('Same Name', 'incoming-same')]);
    const outcome = await importPortableText(file, target, { choices: { 0: 'keep' } });
    expect(outcome.added).toHaveLength(1);
    expect(outcome.added[0].name).toBe('Same Name 2');
    expect(outcome.added[0].id).not.toBe(existing.id);
    expect(target.state.designs.filter((d) => d.name.startsWith('Same Name'))).toHaveLength(2);
  });

  it('skips everything cleanly when all conflicts are skipped and does not create their collections', async () => {
    const target = await freshStore();
    target.saveDesign(design('Solo', 'existing-solo'), { silent: true });
    const incoming = design('Solo', 'incoming-solo');
    const exported = JSON.parse(exportDesigns([incoming], [], [{ name: 'Skipped Shelf', designIds: ['incoming-solo'] }]));
    const outcome = await importPortableText(JSON.stringify(exported), target, { choices: { 0: 'skip' } });
    expect(outcome).toMatchObject({ importedCount: 0, skipped: 1, collections: 0 });
    expect(outcome.added).toEqual([]);
    expect(outcome.replaced).toEqual([]);
    expect(target.state.collections).toHaveLength(0);
    expect(target.state.designs.filter((d) => d.name === 'Solo')).toHaveLength(1);
  });

  it('skipping every design in a bundle changes nothing, including collections and alarms', async () => {
    const target = await freshStore();
    target.saveDesign(design('Solo', 'existing-solo'), { silent: true });
    const incoming = design('Solo', 'incoming-solo');
    const bundle = JSON.parse(exportDesigns([incoming], [], [{ name: 'Skipped Shelf', designIds: ['incoming-solo'] }]));
    bundle.kind = 'bundle';
    bundle.alarms = [{ time: '07:00', label: 'Wake', days: [1, 2], sound: 'chime' }];
    const before = JSON.stringify({ designs: target.state.designs, collections: target.state.collections, alarms: target.state.alarms });
    const outcome = await importPortableText(JSON.stringify(bundle), target, { choices: { 0: 'skip' } });
    expect(outcome).toMatchObject({ importedCount: 0, skipped: 1, extras: 0, collections: 0 });
    expect(JSON.stringify({ designs: target.state.designs, collections: target.state.collections, alarms: target.state.alarms })).toBe(before);
  });

  it('skips a replace when the target design vanished instead of adding an unexpected new design', async () => {
    const target = await freshStore();
    const existing = target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true })!;
    const result = target.importDesignsResolved([design('Alpha', 'incoming-alpha')], [{ choice: 'replace', existingId: 'missing-id' }]);
    expect(result.added).toEqual([]);
    expect(result.replaced).toEqual([]);
    expect(result.skipped).toBe(1);
    expect(result.ids).toEqual([null]);
    expect(target.state.designs.filter((d) => d.name === 'Alpha').map((d) => d.id)).toEqual([existing.id]);
  });

  it('never leaves a half-imported set behind when saving fails after replacements and collections', async () => {
    const target = await freshStore();
    const original = target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true })!;
    const col = target.createCollection('Keep Me');
    target.addToCollection(col.id, original.id);
    const before = JSON.stringify({ designs: target.state.designs, collections: target.state.collections });
    const file = exportDesigns(
      [design('Alpha', 'in-a', 0), design('New One', 'in-new')],
      [],
      [{ name: 'New Shelf', designIds: ['in-a', 'in-new'] }],
    );
    target.persistNow = async () => false;
    await expect(importPortableText(file, target, { choices: { 0: 'replace' } })).rejects.toThrow(/Nothing was imported/i);
    expect(JSON.stringify({ designs: target.state.designs, collections: target.state.collections })).toBe(before);
    expect(target.state.collections).toHaveLength(1);
    expect(target.state.collections[0].designIds).toEqual([original.id]);
  });

  it('allows a replace at the 200-design limit but refuses a keep-both copy', async () => {
    const target = await freshStore();
    const template = design('Bulk', 'bulk-0', 0);
    const bulk: Design[] = [];
    for (let i = 0; i < MAX_LIBRARY_DESIGNS; i++) {
      const d = JSON.parse(JSON.stringify(template)) as Design;
      d.id = `bulk-${i}`;
      d.name = `At Cap ${i}`;
      bulk.push(d);
    }
    target.importDesigns(bulk);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(MAX_LIBRARY_DESIGNS);
    const file = exportDesigns([design('At Cap 0', 'incoming-cap', 0)]);
    const replaced = await importPortableText(file, target, { choices: { 0: 'replace' } });
    expect(replaced.replaced.map((d) => d.id)).toEqual(['bulk-0']);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(MAX_LIBRARY_DESIGNS);
    await expect(importPortableText(file, target, { choices: { 0: 'keep' } })).rejects.toThrow(/library has 200 of 200/i);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(MAX_LIBRARY_DESIGNS);
  });

  it('still refuses an all-new import over the limit before adding anything', async () => {
    const target = await freshStore();
    const template = design('Bulk', 'bulk-0', 0);
    const bulk: Design[] = [];
    for (let i = 0; i < MAX_LIBRARY_DESIGNS; i++) {
      const d = JSON.parse(JSON.stringify(template)) as Design;
      d.id = `bulk-${i}`;
      d.name = `At Cap ${i}`;
      bulk.push(d);
    }
    target.importDesigns(bulk);
    const file = exportDesigns([design('Brand New', 'incoming-new', 0)]);
    await expect(importPortableText(file, target)).rejects.toThrow(/library has 200 of 200/i);
    expect(target.state.designs.some((d) => d.name === 'Brand New')).toBe(false);
  });
});
