import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore, HOUR_CYCLE_MIGRATION } from '../src/store/appStore';
import { BUILTIN_PRESETS } from '../src/presets';
import { importDesignText } from '../src/schema/io';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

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

async function fresh(): Promise<AppStore> {
  const s = new AppStore();
  await s.init();
  return s;
}

beforeEach(async () => {
  mem.clear();
});

describe('storage adapter and boot', () => {
  it('boots with 12 fresh built-in presets when storage is empty', async () => {
    const s = await fresh();
    expect(s.state.ready).toBe(true);
    expect(s.state.designs).toHaveLength(12);
    expect(s.state.designs.every((d) => d.origin === 'builtin')).toBe(true);
    expect(s.state.storageName).toBe('browser-local-storage');
    expect(s.state.favorites).toEqual([]);
    expect(s.state.alarms).toEqual([]);
    expect(s.state.settings.theme).toBe('dark');
  });

  it('persists only user data (built-ins are never written)', async () => {
    const s = await fresh();
    s.createBlankDesign('Mine');
    await s.persistNow();
    const raw = JSON.parse(mem.get('fsc.state.v1')!);
    expect(raw.version).toBe(1);
    expect(raw.designs).toHaveLength(1);
    expect(raw.designs[0].origin).toBe('user');
    expect(raw.settings).toBeTruthy();
  });

  it('survives corrupted storage', async () => {
    mem.set('fsc.state.v1', '{broken json');
    const s = await fresh();
    expect(s.state.designs).toHaveLength(12);
  });

  it('ignores tampered built-ins stored in user data', async () => {
    mem.set(
      'fsc.state.v1',
      JSON.stringify({
        version: 1,
        designs: [{ ...clone(BUILTIN_PRESETS[0]), id: 'preset-minimal', name: 'Hacked', origin: 'builtin' }, { ...clone(BUILTIN_PRESETS[1]), id: 'custom-1', name: 'Custom', origin: 'user' }],
        settings: { theme: 'light' },
        alarms: [],
        collections: [],
        favorites: ['preset-minimal', 'custom-1', 'ghost-id'],
      })
    );
    const s = await fresh();
    const minimal = s.getDesign('preset-minimal')!;
    expect(minimal.origin).toBe('builtin');
    expect(minimal.name).toBe(BUILTIN_PRESETS[0].name);
    expect(s.state.designs).toHaveLength(13);
    expect(s.state.favorites.sort()).toEqual(['custom-1', 'preset-minimal']);
    expect(s.state.settings.theme).toBe('light');
    // settings are merged into current defaults
    expect(s.state.settings.fullscreen).toBeTruthy();
    expect(s.state.settings.shortcuts.length).toBeGreaterThan(0);
  });

  it('reloads saved user designs, settings, alarms and collections', async () => {
    const s1 = await fresh();
    const mine = s1.createBlankDesign('Evening')!;
    mine.elements.push(...clone(BUILTIN_PRESETS[0].elements).slice(0, 2));
    s1.saveDesign(mine, { silent: true });
    s1.updateSettings({ theme: 'light' });
    s1.toggleFavorite(mine.id);
    const alarm = s1.addAlarm({ time: '06:45', label: 'Wake' });
    const col = s1.createCollection('Favorites');
    s1.toggleInCollection(col.id, mine.id);
    s1.assignMonitor('0', mine.id);
    await s1.persistNow();

    const s2 = await fresh();
    expect(s2.state.designs).toHaveLength(13);
    const restored = s2.getDesign(mine.id)!;
    expect(restored.name).toBe('Evening');
    expect(restored.elements).toHaveLength(2);
    expect(s2.state.settings.theme).toBe('light');
    expect(s2.state.favorites).toEqual([mine.id]);
    expect(s2.state.alarms[0]).toMatchObject({ id: alarm.id, time: '06:45', label: 'Wake' });
    expect(s2.state.collections[0].designIds).toEqual([mine.id]);
    expect(s2.state.settings.monitors.assignments['0']).toBe(mine.id);
  });
});

describe('saving rules for built-in presets', () => {
  it('saving a built-in creates a new user copy and leaves the preset intact', async () => {
    const s = await fresh();
    const preset = s.getDesign('preset-minimal')!;
    const before = JSON.stringify(preset);
    const draft = { ...clone(preset), name: 'My Minimal', elements: [...predraft()] };
    const saved = s.saveDesign(draft, { silent: true })!;
    expect(saved.id).not.toBe('preset-minimal');
    expect(saved.origin).toBe('user');
    expect(saved.name).toBe('My Minimal Custom');
    expect(saved.presetKey).toBeUndefined();
    expect(JSON.stringify(s.getDesign('preset-minimal'))).toBe(before);
    expect(s.state.designs).toHaveLength(13);
    expect(s.state.designs.filter((d) => d.origin === 'builtin')).toHaveLength(12);
  });

  it('saving an existing user design updates it in place', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    const saved = s.saveDesign({ ...mine, name: 'Mine Renamed' }, { silent: true })!;
    expect(saved.id).toBe(mine.id);
    expect(s.state.designs.filter((d) => d.name.startsWith('Mine'))).toHaveLength(1);
    expect(s.getDesign(mine.id)!.name).toBe('Mine Renamed');
  });

  it('save as new always creates a copy', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    const copy = s.saveDesign(mine, { asNew: true, silent: true })!;
    expect(copy.id).not.toBe(mine.id);
    expect(s.state.designs).toHaveLength(14);
  });

  it('refuses to rename or delete built-ins', async () => {
    const s = await fresh();
    expect(s.deleteDesign('preset-minimal')).toBe(false);
    expect(s.renameDesign('preset-minimal', 'Nope')).toBe(false);
    expect(s.state.designs).toHaveLength(12);
    expect(s.getDesign('preset-minimal')!.name).not.toBe('Nope');
  });

  it('restoring presets keeps user designs', async () => {
    const s = await fresh();
    s.createBlankDesign('Keep me');
    s.restorePreset();
    expect(s.state.designs).toHaveLength(13);
    expect(s.state.designs.filter((d) => d.origin === 'builtin')).toHaveLength(12);
    expect(s.state.designs.some((d) => d.name === 'Keep me')).toBe(true);
  });

  it('unique names are enforced case-insensitively', async () => {
    const s = await fresh();
    const a = s.createBlankDesign('Evening')!;
    const b = s.createBlankDesign('evening')!;
    expect(b.name).not.toBe(a.name);
    expect(b.name.toLowerCase()).toBe('evening 2');
  });
});

function predraft() {
  const p = clone(BUILTIN_PRESETS[0]);
  p.elements.push(...clone(p.elements.slice(0, 1)));
  return p.elements;
}

describe('duplicate, rename, delete, favorites and collections', () => {
  it('duplicates a built-in into an editable copy', async () => {
    const s = await fresh();
    const copy = s.duplicateDesign('preset-minimal')!;
    expect(copy.origin).toBe('user');
    expect(copy.id).not.toBe('preset-minimal');
    expect(copy.name).toBe(`${BUILTIN_PRESETS[0].name} Copy`);
    expect(copy.elements).toEqual(s.getDesign('preset-minimal')!.elements);
    const copy2 = s.duplicateDesign(copy.id)!;
    expect(copy2.name).toBe(`${BUILTIN_PRESETS[0].name} Copy 2`);
  });

  it('renames user designs', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Old')!;
    expect(s.renameDesign(mine.id, '  New Name  ')).toBe(true);
    expect(s.getDesign(mine.id)!.name).toBe('New Name');
    expect(s.renameDesign(mine.id, '   ')).toBe(false);
  });

  it('deleting a design cleans favorites, collections and monitor assignments', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Temp')!;
    s.toggleFavorite(mine.id);
    const col = s.createCollection('C');
    s.toggleInCollection(col.id, mine.id);
    s.assignMonitor('0', mine.id);
    s.assignMonitor('1', 'preset-minimal');
    expect(s.deleteDesign(mine.id)).toBe(true);
    expect(s.getDesign(mine.id)).toBeUndefined();
    expect(s.state.favorites).toEqual([]);
    expect(s.state.collections[0].designIds).toEqual([]);
    expect(s.state.settings.monitors.assignments).toEqual({ '1': 'preset-minimal' });
    expect(s.deleteDesign('nope')).toBe(false);
  });

  it('toggles favorites and collection membership', async () => {
    const s = await fresh();
    s.toggleFavorite('preset-minimal');
    expect(s.state.favorites).toEqual(['preset-minimal']);
    s.toggleFavorite('preset-minimal');
    expect(s.state.favorites).toEqual([]);
    const c = s.createCollection('Desk');
    s.toggleInCollection(c.id, 'preset-minimal');
    expect(s.state.collections[0].designIds).toEqual(['preset-minimal']);
    s.toggleInCollection(c.id, 'preset-minimal');
    expect(s.state.collections[0].designIds).toEqual([]);
    s.deleteCollection(c.id);
    expect(s.state.collections).toEqual([]);
  });
});

describe('import, alarms, settings and monitors', () => {
  it('imports validated designs with fresh ids and unique names', async () => {
    const s = await fresh();
    const parsed = importDesignText(JSON.stringify(clone(BUILTIN_PRESETS[2])));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const added = s.importDesigns(parsed.designs);
    expect(added).toHaveLength(1);
    expect(added[0].id).not.toBe(BUILTIN_PRESETS[2].id);
    expect(added[0].origin).toBe('imported');
    expect(added[0].name).toBe(`${BUILTIN_PRESETS[2].name} 2`);
    expect(s.getDesign(BUILTIN_PRESETS[2].id)!.origin).toBe('builtin');
    // importing the same file again does not overwrite the first copy
    const again = s.importDesigns(parsed.designs);
    expect(again[0].id).not.toBe(added[0].id);
    expect(s.state.designs).toHaveLength(14);
  });

  it('adds, updates and deletes alarms', async () => {
    const s = await fresh();
    const a = s.addAlarm({ time: '07:30', label: 'Wake', days: [1, 2, 3, 4, 5] });
    expect(s.state.alarms).toHaveLength(1);
    s.updateAlarm(a.id, { enabled: false });
    expect(s.state.alarms[0].enabled).toBe(false);
    s.deleteAlarm(a.id);
    expect(s.state.alarms).toEqual([]);
  });

  it('updates and resets settings without losing shortcut customisation', async () => {
    const s = await fresh();
    s.updateSettings({ theme: 'light', fullscreen: { ...s.state.settings.fullscreen, alwaysOnTop: true } });
    expect(s.state.settings.theme).toBe('light');
    expect(s.state.settings.fullscreen.alwaysOnTop).toBe(true);
    expect(s.state.settings.time.hourCycle).toBe('24h'); // untouched nested defaults survive a merge
    s.updateSettings((cur) => ({ ...cur, reducedMotion: true }));
    expect(s.state.settings.reducedMotion).toBe(true);
    s.updateSettings({ shortcuts: s.state.settings.shortcuts.map((x) => (x.id === 'save' ? { ...x, accel: 'Mod+Alt+S' } : x)) });
    s.resetSettings();
    expect(s.state.settings.theme).toBe('dark');
    expect(s.state.settings.reducedMotion).toBe(false);
    expect(s.state.settings.shortcuts.find((x) => x.id === 'save')!.accel).toBe('Mod+Alt+S');
  });

  it('assigns and clears monitor assignments', async () => {
    const s = await fresh();
    s.assignMonitor('0', 'preset-midnight');
    s.assignMonitor('1', 'preset-oled');
    expect(s.state.settings.monitors.assignments).toEqual({ '0': 'preset-midnight', '1': 'preset-oled' });
    s.assignMonitor('0', null);
    expect(s.state.settings.monitors.assignments).toEqual({ '1': 'preset-oled' });
  });
});

describe('hour-cycle migration for existing marketplace installs (PR #4)', () => {
  function seedOldInstall(extra: Record<string, unknown> = {}) {
    const design = clone(BUILTIN_PRESETS[0]);
    design.id = 'design-market-1';
    design.name = 'Old Market Clock';
    design.origin = 'imported';
    design.createdAt = '2026-12-01T00:00:00Z';
    design.updatedAt = '2026-12-01T00:00:00Z';
    for (const el of design.elements) {
      if (['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock'].includes(el.type)) el.config.hourCycle = '24h';
      if (el.type === 'word-clock') el.config.mode = '24h';
    }
    design.elements[0].name = 'My edited name';
    const clockEl = design.elements.find((el) => ['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock'].includes(el.type))!;
    design.variants = [
      {
        id: 'variant-night-139',
        name: 'Night Variant',
        durationSec: 5,
        elements: [{ ...JSON.parse(JSON.stringify(clockEl)), id: `${clockEl.id}-variant`, name: 'Variant Clock', config: { ...JSON.parse(JSON.stringify(clockEl.config)), hourCycle: '24h' } }],
      },
    ];
    mem.set(
      'fsc.state.v1',
      JSON.stringify({
        version: 1,
        designs: [design],
        settings: { theme: 'light' },
        alarms: [],
        collections: [],
        favorites: ['design-market-1'],
        marketplace: {
          sources: [],
          installed: [
            {
              installId: 'mkt-1',
              catalogId: 'old-market-clock',
              sourceId: 'official',
              kind: 'design',
              name: 'Old Market Clock',
              version: '1.0.0',
              installedAt: '2026-12-01T00:00:00Z',
              designIds: ['design-market-1'],
              componentIds: [],
              shaderIds: [],
            },
          ],
          shaders: [],
          catalogs: {},
        },
        ...extra,
      })
    );
  }

  it('switches installed marketplace clocks to inherit on first load and keeps other edits', async () => {
    seedOldInstall();
    const s = await fresh();
    const d = s.getDesign('design-market-1')!;
    expect(d.name).toBe('Old Market Clock');
    expect(d.elements[0].name).toBe('My edited name');
    for (const el of d.elements) {
      if (['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock'].includes(el.type)) expect(el.config.hourCycle).toBe('inherit');
      if (el.type === 'word-clock') expect(el.config.mode).toBe('inherit');
    }
    // Saved variants of an installed design migrate too, keeping their own edits.
    expect(d.variants).toHaveLength(1);
    expect(d.variants![0].name).toBe('Night Variant');
    expect(d.variants![0].durationSec).toBe(5);
    const variantClock = d.variants![0].elements.find((el) => ['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock'].includes(el.type))!;
    expect(variantClock.name).toBe('Variant Clock');
    expect(variantClock.config.hourCycle).toBe('inherit');
    expect(s.state.migrations).toContain(HOUR_CYCLE_MIGRATION);
    await s.persistNow();
    const saved = JSON.parse(mem.get('fsc.state.v1')!);
    expect(saved.migrations).toContain(HOUR_CYCLE_MIGRATION);
  });

  it('does not override an explicit hour cycle chosen after the migration', async () => {
    seedOldInstall({ migrations: [HOUR_CYCLE_MIGRATION] });
    const raw = JSON.parse(mem.get('fsc.state.v1')!);
    for (const el of raw.designs[0].elements) {
      if (['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock'].includes(el.type)) el.config.hourCycle = '12h';
    }
    mem.set('fsc.state.v1', JSON.stringify(raw));
    const s = await fresh();
    const d = s.getDesign('design-market-1')!;
    const clock = d.elements.find((el) => ['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock'].includes(el.type))!;
    expect(clock.config.hourCycle).toBe('12h');
  });
});

describe('1.4.0 shortcut list migration', () => {
  it('adds new default shortcuts to saved lists without losing custom accelerators', async () => {
    mem.clear();
    const s = await fresh();
    s.updateSettings({ shortcuts: [{ id: 'open-clock', label: 'Open fullscreen clock (global)', accel: 'Mod+Shift+O', scope: 'global' }] as never });
    await s.persistNow();
    const s2 = await fresh();
    const shortcuts = s2.state.settings.shortcuts;
    expect(shortcuts.map((x) => x.id)).toEqual(expect.arrayContaining(['open-clock', 'show-app', 'screensaver']));
    expect(shortcuts.find((x) => x.id === 'open-clock')?.accel).toBe('Mod+Shift+O');
    expect(shortcuts.find((x) => x.id === 'screensaver')?.accel).toBe('Mod+Alt+L');
    expect(shortcuts.find((x) => x.id === 'screensaver')?.scope).toBe('global');
  });
});
