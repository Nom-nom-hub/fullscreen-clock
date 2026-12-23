import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { createDesign, defaultSettings } from '../src/schema/defaults';
import { exportDesigns } from '../src/schema/io';
import type { Design } from '../src/schema/types';
import { importPortableText, planPortableImport } from '../src/services/portable';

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

function design(name: string, id: string): Design {
  const d = createDesign(name);
  d.id = id;
  d.origin = 'user';
  return d;
}

describe('1.7.0 defect regressions: import conflicts and bundles', () => {
  it('never replaces the same design twice when one file repeats a name', async () => {
    const target = await freshStore();
    const existing = target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true })!;
    const first = design('Alpha', 'incoming-one');
    first.description = 'first copy';
    const second = design('Alpha', 'incoming-two');
    second.description = 'second copy';
    const file = exportDesigns([first, second]);

    const plan = planPortableImport(file, target);
    expect(plan.items).toHaveLength(2);
    expect(plan.items[0]).toMatchObject({ duplicate: true, existingId: existing.id, replaceable: true });
    expect(plan.items[1]).toMatchObject({ duplicate: true, existingId: existing.id, replaceable: false });

    const outcome = await importPortableText(file, target, { choices: { 0: 'replace', 1: 'keep' } });
    expect(outcome.replaced).toHaveLength(1);
    expect(outcome.added).toHaveLength(1);
    expect(target.getDesign(existing.id)!.description).toBe('first copy');
    expect(target.state.designs.filter((d) => d.name.startsWith('Alpha'))).toHaveLength(2);
    const copy = target.state.designs.find((d) => d.name === 'Alpha 2');
    expect(copy?.description).toBe('second copy');
    expect(copy?.id).not.toBe(existing.id);
  });

  it('keeps a later copy instead of overwriting an earlier replace in the store API', async () => {
    const target = await freshStore();
    const existing = target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true })!;
    const first = design('Alpha', 'incoming-one');
    first.description = 'first';
    const second = design('Alpha', 'incoming-two');
    second.description = 'second';
    const result = target.importDesignsResolved(
      [first, second],
      [
        { choice: 'replace', existingId: existing.id },
        { choice: 'replace', existingId: existing.id },
      ],
    );
    expect(result.replaced).toHaveLength(1);
    expect(result.added).toHaveLength(1);
    expect(target.getDesign(existing.id)!.description).toBe('first');
    expect(target.state.designs.filter((d) => d.name.startsWith('Alpha'))).toHaveLength(2);
  });

  it('does not create a collection whose members were all skipped in a mixed bundle import', async () => {
    const target = await freshStore();
    target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true });
    const alpha = design('Alpha', 'incoming-alpha');
    const beta = design('Beta', 'incoming-beta');
    const file = JSON.parse(exportDesigns([alpha, beta], [], [
      { name: 'Alpha Shelf', designIds: ['incoming-alpha'] },
      { name: 'Beta Shelf', designIds: ['incoming-beta'] },
      { name: 'Empty Shelf', designIds: [] },
    ]));
    file.kind = 'bundle';
    const outcome = await importPortableText(JSON.stringify(file), target, { choices: { 0: 'skip', 1: 'keep' } });
    expect(outcome.added.map((d) => d.name)).toEqual(['Beta']);
    const names = target.state.collections.map((c) => c.name);
    expect(names).toContain('Beta Shelf');
    expect(names).toContain('Empty Shelf');
    expect(names).not.toContain('Alpha Shelf');
    expect(target.state.collections.find((c) => c.name === 'Beta Shelf')!.designIds).toEqual([outcome.added[0].id]);
    expect(target.state.collections.find((c) => c.name === 'Empty Shelf')!.designIds).toEqual([]);
  });

  it('restores bundle settings and remaps design references to the imported ids', async () => {
    const target = await freshStore();
    const incoming = design('Alpha', 'incoming-alpha');
    const settings = defaultSettings();
    settings.theme = 'light';
    settings.clockTheme = 'light';
    settings.defaultDesignId = 'incoming-alpha';
    settings.monitors.assignments = { 'display-b': 'incoming-alpha' };
    settings.monitors.dayNight = {
      primary: {
        enabled: true,
        dayDesignId: 'incoming-alpha',
        nightDesignId: null,
        dayStart: '06:30',
        nightStart: '21:15',
      },
    };
    settings.windows.saved = [{
      id: 'win-1',
      designId: 'incoming-alpha',
      monitorKey: '1',
      alwaysOnTop: true,
      clockTheme: 'dark',
    }];
    const file = JSON.parse(exportDesigns([incoming]));
    file.kind = 'bundle';
    file.settings = settings;

    const outcome = await importPortableText(JSON.stringify(file), target);
    expect(outcome.settingsRestored).toBe(true);
    const imported = outcome.added[0];
    expect(imported.name).toBe('Alpha');
    expect(target.state.settings.theme).toBe('light');
    expect(target.state.settings.clockTheme).toBe('light');
    expect(target.state.settings.defaultDesignId).toBe(imported.id);
    expect(target.state.settings.monitors.assignments).toEqual({ 'display-b': imported.id });
    expect(target.state.settings.monitors.dayNight.primary).toMatchObject({
      enabled: true,
      dayDesignId: imported.id,
      nightDesignId: null,
      dayStart: '06:30',
      nightStart: '21:15',
    });
    expect(target.state.settings.windows.saved).toEqual([{
      id: 'win-1',
      designId: imported.id,
      monitorKey: '1',
      alwaysOnTop: true,
      clockTheme: 'dark',
    }]);
  });

  it('drops settings references to skipped designs even when another design imports and the skipped id collides with a library design', async () => {
    const target = await freshStore();
    target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true });
    // This unrelated library design happens to have the same id as the incoming skipped copy.
    const unrelated = target.saveDesign(design('Keep Existing', 'incoming-alpha'), { silent: true })!;
    const alpha = design('Alpha', 'incoming-alpha');
    const beta = design('Beta', 'incoming-beta');
    const settings = defaultSettings();
    settings.monitors.assignments = { 'display-b': 'incoming-alpha' };
    settings.monitors.dayNight = {
      primary: { enabled: true, dayDesignId: 'incoming-alpha', nightDesignId: null, dayStart: '07:00', nightStart: '19:00' },
    };
    settings.windows.saved = [{ id: 'w1', designId: 'incoming-alpha', monitorKey: '1', alwaysOnTop: false, clockTheme: 'auto' }];
    const file = JSON.parse(exportDesigns([alpha, beta]));
    file.kind = 'bundle';
    file.settings = settings;
    const outcome = await importPortableText(JSON.stringify(file), target, { choices: { 0: 'skip', 1: 'keep' } });
    expect(outcome.importedCount).toBe(1);
    expect(outcome.added[0].name).toBe('Beta');
    expect(outcome.settingsRestored).toBe(true);
    // None of the restored references may point at the skipped copy or at the unrelated same-id design.
    expect(target.getDesign(unrelated.id)!.name).toBe('Keep Existing');
    expect(target.state.settings.monitors.assignments).toEqual({});
    expect(target.state.settings.monitors.dayNight.primary.dayDesignId).toBeNull();
    expect(target.state.settings.monitors.dayNight.primary.nightDesignId).toBeNull();
    expect(target.state.settings.windows.saved).toEqual([]);
  });

  it('skips every design cleanly when all are skipped (no settings change)', async () => {
    const target = await freshStore();
    target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true });
    const incoming = design('Alpha', 'incoming-alpha');
    const settings = defaultSettings();
    settings.monitors.assignments = { 'display-b': 'incoming-alpha' };
    const file = JSON.parse(exportDesigns([incoming]));
    file.kind = 'bundle';
    file.settings = settings;
    const outcome = await importPortableText(JSON.stringify(file), target, { choices: { 0: 'skip' } });
    expect(outcome.importedCount).toBe(0);
    expect(outcome.settingsRestored).toBe(false);
    expect(target.state.settings.monitors.assignments).toEqual({});
  });

  it('refuses to overwrite a design edited after the import was planned', async () => {
    const target = await freshStore();
    const existing = target.saveDesign(design('Alpha', 'existing-alpha'), { silent: true })!;
    const incoming = design('Alpha', 'incoming-alpha');
    incoming.description = 'from file';
    const plannedUpdatedAt = existing.updatedAt;
    await new Promise((r) => setTimeout(r, 5));
    target.saveDesign({ ...existing, description: 'newer edit' }, { silent: true });
    const result = target.importDesignsResolved(
      [incoming],
      [{ choice: 'replace', existingId: existing.id, expectedUpdatedAt: plannedUpdatedAt }],
    );
    expect(result.replaced).toEqual([]);
    expect(result.skipped).toBe(1);
    expect(target.getDesign(existing.id)!.description).toBe('newer edit');
  });

  it('rolls back an import without dropping edits made while the save was pending', async () => {
    const s = await freshStore();
    const before = s.state;
    const imported = s.createBlankDesign('Imported')!;
    const afterImport = s.state;
    const liveEdit = s.createBlankDesign('Live Edit')!;
    s.rollbackSnapshot(before, afterImport);
    expect(s.getDesign(imported.id)).toBeUndefined();
    expect(s.getDesign(liveEdit.id)?.name).toBe('Live Edit');
  });
});
