import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { BUILTIN_PRESETS } from '../src/presets';
import type { DayNightSchedule, Design, Settings } from '../src/schema/types';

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

beforeEach(() => mem.clear());

async function boot(): Promise<AppStore> {
  const store = new AppStore();
  await store.init();
  return store;
}

/** A valid custom design carried over from an older install. */
function legacyDesign(id: string, name: string, origin: 'user' | 'imported'): Design {
  const d = clone(BUILTIN_PRESETS[0]);
  d.id = id;
  d.name = name;
  d.origin = origin;
  d.presetKey = undefined;
  d.createdAt = '2026-09-01T10:00:00.000Z';
  d.updatedAt = '2026-09-02T10:00:00.000Z';
  return d;
}

const daySchedule: DayNightSchedule = {
  enabled: true,
  dayDesignId: 'custom-day',
  nightDesignId: 'imported-night',
  dayStart: '06:30',
  nightStart: '20:15',
};

describe('1.7.0 upgrade lock-in: installs from 1.5.0 and 1.6.0 keep their data', () => {
  it('keeps library, collections, saved windows, assignments and defaults when upgrading from 1.5.0', async () => {
    // Shaped like a 1.5.0 save: no monitors.dayNight, no newer settings sections,
    // no screensaver hotkey entry in the saved shortcut list.
    const oldSave = {
      version: 1,
      designs: [
        legacyDesign('custom-150', 'Kitchen 1.5', 'user'),
        legacyDesign('imported-150', 'Imported 1.5', 'imported'),
      ],
      settings: {
        theme: 'light',
        clockTheme: 'dark',
        defaultDesignId: 'custom-150',
        time: { hourCycle: '12h', timezone: 'local' },
        monitors: {
          assignments: { 'display-a': 'custom-150', 'display-b': 'imported-150' },
          overrides: { 'display-a': { clockTheme: 'light', alwaysOnTop: true } },
        },
        windows: {
          restoreOnLaunch: true,
          saved: [
            { id: 'win-a', designId: 'custom-150', monitorKey: '0', alwaysOnTop: true, clockTheme: 'light' },
            { id: 'win-b', designId: 'imported-150', monitorKey: '1', alwaysOnTop: false, clockTheme: 'auto' },
          ],
        },
        shortcuts: [{ id: 'open-clock', label: 'Open fullscreen clock (global)', accel: 'Mod+Shift+O', scope: 'global' }],
      },
      alarms: [{ id: 'alarm-150', time: '06:45', label: 'Wake', enabled: true, days: [1, 2, 3, 4, 5], sound: 'chime', createdAt: '2026-09-01T00:00:00.000Z' }],
      collections: [
        { id: 'col-morning', name: 'Morning', designIds: ['custom-150', 'imported-150'], createdAt: '2026-09-03T00:00:00.000Z' },
        { id: 'col-night', name: 'Night', designIds: ['imported-150'], createdAt: '2026-09-04T00:00:00.000Z' },
      ],
      favorites: ['custom-150', 'imported-150'],
      migrations: [],
    };
    mem.set('fsc.state.v1', JSON.stringify(oldSave));

    const s = await boot();

    // Library: both user and imported designs survive, built-ins are still present.
    expect(s.getDesign('custom-150')?.name).toBe('Kitchen 1.5');
    expect(s.getDesign('custom-150')?.origin).toBe('user');
    expect(s.getDesign('imported-150')?.name).toBe('Imported 1.5');
    expect(s.getDesign('imported-150')?.origin).toBe('imported');
    expect(s.state.designs.filter((d) => d.origin === 'builtin')).toHaveLength(12);

    // Collections keep their order and design order.
    expect(s.state.collections.map((c) => c.id)).toEqual(['col-morning', 'col-night']);
    expect(s.state.collections.map((c) => c.name)).toEqual(['Morning', 'Night']);
    expect(s.state.collections[0].designIds).toEqual(['custom-150', 'imported-150']);
    expect(s.state.collections[1].designIds).toEqual(['imported-150']);

    // Saved clock windows survive with every field.
    expect(s.state.settings.windows.restoreOnLaunch).toBe(true);
    expect(s.state.settings.windows.saved).toEqual(oldSave.settings.windows.saved);

    // Per-display assignments and overrides survive.
    expect(s.state.settings.monitors.assignments).toEqual({ 'display-a': 'custom-150', 'display-b': 'imported-150' });
    expect(s.state.settings.monitors.overrides).toEqual({ 'display-a': { clockTheme: 'light', alwaysOnTop: true } });

    // Settings and older preferences survive; newer day/night settings start empty.
    expect(s.state.settings.theme).toBe('light');
    expect(s.state.settings.clockTheme).toBe('dark');
    expect(s.state.settings.time.hourCycle).toBe('12h');
    expect(s.state.settings.monitors.dayNight).toEqual({});
    expect(s.state.alarms[0]).toMatchObject({ id: 'alarm-150', time: '06:45', label: 'Wake' });
    expect(s.state.favorites).toEqual(['custom-150', 'imported-150']);
    // New defaults are merged in without dropping the saved global hotkey.
    expect(s.state.settings.shortcuts.find((x) => x.id === 'open-clock')?.accel).toBe('Mod+Shift+O');
    expect(s.state.settings.shortcuts.some((x) => x.id === 'screensaver')).toBe(true);

    // The migrated save written back still carries the upgrade data.
    const saved = JSON.parse(mem.get('fsc.state.v1')!) as { settings: Settings; collections: unknown[]; designs: Design[] };
    expect(saved.designs.map((d) => d.id).sort()).toEqual(['custom-150', 'imported-150']);
    expect(saved.collections).toHaveLength(2);
    expect(saved.settings.windows.saved).toHaveLength(2);
    expect(saved.settings.monitors.assignments).toEqual({ 'display-a': 'custom-150', 'display-b': 'imported-150' });
    expect(saved.settings.monitors.dayNight).toEqual({});
  });

  it('keeps library, collections, saved windows, assignments and day/night schedules when upgrading from 1.6.0', async () => {
    // Shaped like a 1.6.0 save: full settings including per-display day/night schedules.
    const oldSave = {
      version: 1,
      designs: [
        legacyDesign('custom-day', 'Day Clock 1.6', 'user'),
        legacyDesign('imported-night', 'Night Clock 1.6', 'imported'),
      ],
      settings: {
        theme: 'dark',
        clockTheme: 'light',
        defaultDesignId: 'custom-day',
        defaultEnvironment: 'library',
        fullscreen: { cursorHide: true, cursorHideDelay: 3, dimming: 0, dimAfter: 10, alwaysOnTop: true, escapeAction: 'exit', hideChrome: true, backgroundColor: '#000000' },
        screensaver: { enabled: true, idleMinutes: 5, mode: 'fullscreen', exitOnInput: true },
        accessibility: { highContrast: true, largeText: false, underlineLinks: false, keyboardHints: true },
        backups: { auto: true, intervalMinutes: 15, keep: 10 },
        history: { enabled: true, maxPerDesign: 20 },
        performance: { showOverlay: false, showOnClocks: false },
        windows: {
          restoreOnLaunch: false,
          saved: [
            { id: 'win-160-a', designId: 'custom-day', monitorKey: '0', alwaysOnTop: true, clockTheme: 'dark' },
            { id: 'win-160-b', designId: 'imported-night', monitorKey: '1', alwaysOnTop: false, clockTheme: 'light' },
          ],
        },
        monitors: {
          assignments: { 'display-a': 'custom-day', 'display-b': 'imported-night' },
          perMonitor: true,
          overrides: { 'display-b': { clockTheme: 'light', alwaysOnTop: true } },
          reconcileOnChange: false,
          dayNight: {
            'display-a': daySchedule,
            'display-b': { ...daySchedule, dayStart: '08:00', nightStart: '18:00', dayDesignId: 'imported-night', nightDesignId: 'custom-day' },
          },
        },
      },
      alarms: [],
      collections: [
        { id: 'col-160', name: 'Scheduled', designIds: ['custom-day', 'imported-night'], createdAt: '2026-11-01T00:00:00.000Z' },
      ],
      favorites: ['custom-day'],
      migrations: ['hour-cycle-inherit-installs', 'hour-cycle-inherit-all-designs'],
    };
    mem.set('fsc.state.v1', JSON.stringify(oldSave));

    const s = await boot();

    expect(s.getDesign('custom-day')?.name).toBe('Day Clock 1.6');
    expect(s.getDesign('imported-night')?.name).toBe('Night Clock 1.6');
    expect(s.state.collections).toHaveLength(1);
    expect(s.state.collections[0]).toMatchObject({ id: 'col-160', name: 'Scheduled', designIds: ['custom-day', 'imported-night'] });
    expect(s.state.settings.windows.restoreOnLaunch).toBe(false);
    expect(s.state.settings.windows.saved).toEqual(oldSave.settings.windows.saved);
    expect(s.state.settings.monitors.assignments).toEqual({ 'display-a': 'custom-day', 'display-b': 'imported-night' });
    expect(s.state.settings.monitors.perMonitor).toBe(true);
    expect(s.state.settings.monitors.reconcileOnChange).toBe(false);
    expect(s.state.settings.monitors.overrides).toEqual({ 'display-b': { clockTheme: 'light', alwaysOnTop: true } });
    // Day/night schedules survive intact, keyed the same way.
    expect(s.state.settings.monitors.dayNight).toEqual(oldSave.settings.monitors.dayNight);
    expect(s.state.settings.monitors.dayNight['display-a']).toEqual(daySchedule);
    expect(s.state.settings.screensaver).toMatchObject({ enabled: true, idleMinutes: 5, mode: 'fullscreen' });
    expect(s.state.settings.fullscreen.alwaysOnTop).toBe(true);
    expect(s.state.settings.accessibility.highContrast).toBe(true);
    expect(s.state.settings.defaultDesignId).toBe('custom-day');

    // A subsequent save (for example after any edit) still writes all upgrade data.
    await s.persistNow();
    const saved = JSON.parse(mem.get('fsc.state.v1')!) as { settings: Settings; collections: unknown[] };
    expect(saved.settings.monitors.dayNight).toEqual(oldSave.settings.monitors.dayNight);
    expect(saved.settings.windows.saved).toHaveLength(2);
    expect(saved.settings.monitors.assignments).toEqual({ 'display-a': 'custom-day', 'display-b': 'imported-night' });
    expect(saved.collections).toHaveLength(1);
  });
});
