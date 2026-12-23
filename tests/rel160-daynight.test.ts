import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { createDesign, defaultSettings } from '../src/schema/defaults';
import type { DayNightSchedule, Settings } from '../src/schema/types';
import {
  dayNightKey,
  defaultDayNightSchedule,
  effectiveDesignForMonitor,
  localMinutes,
  parseTimeMinutes,
  planClockWindowScheduleUpdates,
  removeDesignFromSchedules,
  sanitizeDayNightMap,
  scheduleForMonitor,
  timeOfDayPeriod,
} from '../src/services/dayNight';
import { applyScheduleToScreensaverTargets, scheduledDesignForScreensaver, screensaverMonitorTargets } from '../src/services/screensaver';
import { applyDesignRemap } from '../src/services/dedupe';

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

const single = { id: 0, name: 'This display', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0, key: 'display-a' };
const second = { id: 1, name: 'Second display', width: 2560, height: 1440, scaleFactor: 1, isPrimary: false, x: 1920, y: 0, key: 'display-b' };

function schedule(patch: Partial<DayNightSchedule> = {}): DayNightSchedule {
  return { ...defaultDayNightSchedule(), enabled: true, dayDesignId: 'day', nightDesignId: 'night', dayStart: '07:00', nightStart: '19:00', ...patch };
}

function at(hour: number, minute = 0): Date {
  const d = new Date(2026, 5, 15, hour, minute, 0, 0);
  return d;
}

function settingsWithDayNight(map: Record<string, DayNightSchedule>, patch: Partial<Settings> = {}): Settings {
  const s = defaultSettings();
  s.monitors.dayNight = map;
  return { ...s, ...patch, monitors: { ...s.monitors, ...(patch.monitors ?? {}) } };
}

describe('1.6.0 day/night time rules', () => {
  it('parses strict 24-hour switch times', () => {
    expect(parseTimeMinutes('07:00')).toBe(420);
    expect(parseTimeMinutes('19:30')).toBe(1170);
    expect(parseTimeMinutes('23:59')).toBe(1439);
    expect(parseTimeMinutes('24:00')).toBeNull();
    expect(parseTimeMinutes('7:00')).toBeNull();
    expect(parseTimeMinutes('noon')).toBeNull();
    expect(parseTimeMinutes(undefined)).toBeNull();
  });

  it('switches at the chosen minutes and stays stable for the whole minute', () => {
    expect(timeOfDayPeriod(419, '07:00', '19:00')).toBe('night'); // 06:59
    expect(timeOfDayPeriod(420, '07:00', '19:00')).toBe('day'); // 07:00
    expect(timeOfDayPeriod(420, '07:00', '19:00')).toBe('day'); // repeated at 07:00
    expect(timeOfDayPeriod(1139, '07:00', '19:00')).toBe('day'); // 18:59
    expect(timeOfDayPeriod(1140, '07:00', '19:00')).toBe('night'); // 19:00
    // Seconds inside the same minute do not change the answer, so polling cannot flip back and forth.
    expect(timeOfDayPeriod(localMinutes(new Date(2026, 5, 15, 6, 59, 59)), '07:00', '19:00')).toBe('night');
    expect(timeOfDayPeriod(localMinutes(new Date(2026, 5, 15, 7, 0, 0)), '07:00', '19:00')).toBe('day');
    expect(timeOfDayPeriod(localMinutes(new Date(2026, 5, 15, 7, 0, 59)), '07:00', '19:00')).toBe('day');
  });

  it('handles a day window that wraps past midnight', () => {
    expect(timeOfDayPeriod(1199, '20:00', '06:00')).toBe('night'); // 19:59
    expect(timeOfDayPeriod(1200, '20:00', '06:00')).toBe('day'); // 20:00
    expect(timeOfDayPeriod(0, '20:00', '06:00')).toBe('day'); // 00:00
    expect(timeOfDayPeriod(359, '20:00', '06:00')).toBe('day'); // 05:59
    expect(timeOfDayPeriod(360, '20:00', '06:00')).toBe('night'); // 06:00
  });

  it('keeps the day design when both switch times are equal or a time is invalid', () => {
    expect(timeOfDayPeriod(0, '07:00', '07:00')).toBe('day');
    expect(timeOfDayPeriod(420, '07:00', '07:00')).toBe('day');
    expect(timeOfDayPeriod(1200, '07:00', '07:00')).toBe('day');
    expect(timeOfDayPeriod(1200, 'bad', '19:00')).toBe('day');
    expect(timeOfDayPeriod(1200, '07:00', '99:99')).toBe('day');
  });
});

describe('1.6.0 day/night design selection per display', () => {
  const exists = (id: string) => ['day', 'night', 'assigned', 'preset-default'].includes(id);

  it('picks the day and night designs for a single display keyed as primary', () => {
    expect(dayNightKey(single, 1)).toBe('primary');
    expect(dayNightKey(second, 2)).toBe('display-b');
    const args = {
      monitor: single,
      totalMonitors: 1,
      schedules: { primary: schedule() },
      assignments: {} as Record<string, string>,
      defaultDesignId: 'preset-default',
      now: at(8),
      designExists: exists,
    };
    expect(effectiveDesignForMonitor(args)).toBe('day');
    expect(effectiveDesignForMonitor({ ...args, now: at(20) })).toBe('night');
    expect(scheduleForMonitor({ primary: schedule() }, single, 1)?.dayStart).toBe('07:00');
  });

  it('uses the one design that is set for both periods and never goes blank', () => {
    const base = {
      monitor: single,
      totalMonitors: 1,
      assignments: {} as Record<string, string>,
      defaultDesignId: 'preset-default',
      designExists: exists,
    };
    const onlyDay = { primary: schedule({ nightDesignId: null }) };
    expect(effectiveDesignForMonitor({ ...base, schedules: onlyDay, now: at(8) })).toBe('day');
    expect(effectiveDesignForMonitor({ ...base, schedules: onlyDay, now: at(20) })).toBe('day');
    const onlyNight = { primary: schedule({ dayDesignId: null }) };
    expect(effectiveDesignForMonitor({ ...base, schedules: onlyNight, now: at(8) })).toBe('night');
    expect(effectiveDesignForMonitor({ ...base, schedules: onlyNight, now: at(20) })).toBe('night');
  });

  it('falls back to the other period design, then to the assignment/default when a scheduled design is missing', () => {
    const base = {
      monitor: single,
      totalMonitors: 1,
      assignments: { 'display-a': 'assigned' },
      defaultDesignId: 'preset-default',
      designExists: exists,
      now: at(8),
    };
    // Day design missing: use the night design instead of breaking.
    expect(effectiveDesignForMonitor({ ...base, schedules: { primary: schedule({ dayDesignId: 'deleted' }) } })).toBe('night');
    // Both missing: use the display assignment, then the default.
    const none = { primary: schedule({ dayDesignId: 'deleted', nightDesignId: 'deleted too' }) };
    expect(effectiveDesignForMonitor({ ...base, schedules: none })).toBe('assigned');
    expect(effectiveDesignForMonitor({ ...base, schedules: none, assignments: {} })).toBe('preset-default');
    // Disabled schedule keeps the normal requested/assigned design.
    expect(effectiveDesignForMonitor({ ...base, schedules: { primary: schedule({ enabled: false }) }, requestedDesignId: 'night' })).toBe('night');
  });

  it('keeps the single-display primary schedule on the primary display after a second display appears', () => {
    const map = { primary: schedule() };
    expect(scheduleForMonitor(map, single, 2)?.dayDesignId).toBe('day');
    expect(effectiveDesignForMonitor({
      monitor: single,
      totalMonitors: 2,
      schedules: map,
      assignments: {},
      defaultDesignId: 'preset-default',
      now: at(8),
      designExists: exists,
    })).toBe('day');
    expect(effectiveDesignForMonitor({
      monitor: second,
      totalMonitors: 2,
      schedules: map,
      assignments: {},
      defaultDesignId: 'preset-default',
      now: at(8),
      designExists: exists,
    })).toBe('preset-default');
  });

  it('keeps separate schedules for two displays', () => {
    const map = { 'display-a': schedule(), 'display-b': schedule({ dayDesignId: 'preset-default', nightDesignId: 'night', dayStart: '09:00', nightStart: '21:00' }) };
    const a = effectiveDesignForMonitor({ monitor: single, totalMonitors: 2, schedules: map, assignments: {}, defaultDesignId: 'preset-default', now: at(8), designExists: exists });
    const b = effectiveDesignForMonitor({ monitor: second, totalMonitors: 2, schedules: map, assignments: {}, defaultDesignId: 'preset-default', now: at(10), designExists: exists });
    expect(a).toBe('day');
    expect(b).toBe('preset-default');
  });
});

describe('1.6.0 day/night clock windows and screensaver', () => {
  it('plans one update at the switch and no repeated updates on later ticks', () => {
    const monitors = [single, second];
    const settings = settingsWithDayNight({ 'display-a': schedule(), 'display-b': schedule({ dayDesignId: null, nightDesignId: 'night' }) });
    const windows = [
      { label: 'clock-1', designId: 'day', monitorId: 0, theme: 'dark' as const, alwaysOnTop: true },
      { label: 'clock-2', designId: 'night', monitorId: 1, theme: 'auto' as const, screensaver: true },
      { label: 'clock-3', designId: 'day', monitorId: 0, theme: 'auto' as const },
    ];
    const exists = (id: string) => ['day', 'night', 'preset-default'].includes(id);
    expect(planClockWindowScheduleUpdates(windows, monitors, settings, at(8), exists)).toEqual([]);
    const updates = planClockWindowScheduleUpdates(windows, monitors, settings, at(20), exists);
    expect(updates).toEqual([
      { label: 'clock-1', designId: 'night', monitorId: 0, theme: 'dark', alwaysOnTop: true, screensaver: false },
      { label: 'clock-3', designId: 'night', monitorId: 0, theme: 'auto', alwaysOnTop: false, screensaver: false },
    ]);
    // Once the window shows the scheduled design, the next ticks do not reopen it.
    expect(planClockWindowScheduleUpdates(
      windows.map((w) => (w.monitorId === 0 ? { ...w, designId: 'night' } : w)),
      monitors,
      settings,
      at(20),
      exists,
    )).toEqual([]);
    // Same design for day and night never causes a reopen.
    const same = settingsWithDayNight({ 'display-a': schedule({ dayDesignId: 'day', nightDesignId: 'day' }) });
    expect(planClockWindowScheduleUpdates([windows[0]], monitors, same, at(20), exists)).toEqual([]);
    // Disabled schedules leave windows alone.
    const off = settingsWithDayNight({ 'display-a': schedule({ enabled: false }) });
    expect(planClockWindowScheduleUpdates(windows, monitors, off, at(20), exists)).toEqual([]);
  });

  it('applies the schedule to desktop screensaver targets and the browser overlay design', () => {
    const monitors = [single, second];
    const settings = settingsWithDayNight({
      'display-a': schedule(),
      'display-b': schedule({ dayDesignId: 'night', nightDesignId: 'night' }),
    });
    settings.monitors.assignments = { 'display-a': 'preset-default', 'display-b': 'preset-default' };
    const exists = (id: string) => ['day', 'night', 'preset-default'].includes(id);
    const base = screensaverMonitorTargets(monitors, settings.monitors.assignments, 'preset-default');
    expect(base).toEqual([
      { monitorId: 0, designId: 'preset-default' },
      { monitorId: 1, designId: 'preset-default' },
    ]);
    const night = applyScheduleToScreensaverTargets(base, monitors, settings, at(20), exists);
    expect(night).toEqual([
      { monitorId: 0, designId: 'night' },
      { monitorId: 1, designId: 'night' },
    ]);
    expect(scheduledDesignForScreensaver(monitors, settings, at(8), exists)).toBe('day');
    expect(scheduledDesignForScreensaver(monitors, settings, at(20), exists)).toBe('night');
    expect(scheduledDesignForScreensaver(monitors, settingsWithDayNight({}), at(20), exists)).toBe('preset-minimal');
  });
});

describe('1.6.0 day/night persistence and cleanup', () => {
  it('sanitizes stored schedules and survives a restart', async () => {
    expect(sanitizeDayNightMap('nope')).toEqual({});
    const cleaned = sanitizeDayNightMap({
      primary: { enabled: true, dayDesignId: 'day', nightDesignId: 'night', dayStart: '07:00', nightStart: '19:00' },
      bad: { enabled: 'yes', dayStart: '99:00' },
      junk: 'nope',
    });
    expect(cleaned.primary.enabled).toBe(true);
    expect(cleaned.bad).toMatchObject({ enabled: false, dayDesignId: null, nightDesignId: null, dayStart: '07:00', nightStart: '19:00' });
    expect(cleaned.junk).toBeUndefined();

    mem.clear();
    const s1 = new AppStore();
    await s1.init();
    const day = s1.createBlankDesign('Day')!;
    const night = s1.createBlankDesign('Night')!;
    s1.updateSettings({
      monitors: {
        ...s1.state.settings.monitors,
        dayNight: {
          primary: { enabled: true, dayDesignId: day.id, nightDesignId: night.id, dayStart: '06:30', nightStart: '21:15' },
        },
      },
    });
    await s1.persistNow();
    const s2 = new AppStore();
    await s2.init();
    expect(s2.state.settings.monitors.dayNight.primary).toEqual({
      enabled: true,
      dayDesignId: day.id,
      nightDesignId: night.id,
      dayStart: '06:30',
      nightStart: '21:15',
    });

    // Deleting a design clears only its schedule slot; the other design still covers both periods.
    s2.deleteDesign(day.id);
    expect(s2.state.settings.monitors.dayNight.primary.dayDesignId).toBeNull();
    expect(s2.state.settings.monitors.dayNight.primary.nightDesignId).toBe(night.id);
    expect(removeDesignFromSchedules(s2.state.settings.monitors.dayNight, night.id).primary.nightDesignId).toBeNull();
  });

  it('remaps schedule design ids when old duplicate designs are merged at load', () => {
    const settings = settingsWithDayNight({ primary: schedule({ dayDesignId: 'old-dup', nightDesignId: 'night' }) });
    const remapped = applyDesignRemap(new Map([['old-dup', 'kept-copy']]), {
      settings,
      favorites: [],
      collections: [],
      history: [],
    });
    expect(remapped.settings.monitors.dayNight.primary.dayDesignId).toBe('kept-copy');
    expect(remapped.settings.monitors.dayNight.primary.nightDesignId).toBe('night');
  });

  it('default settings start with automatic switching off and no schedules', () => {
    const s = defaultSettings();
    expect(s.monitors.dayNight).toEqual({});
    expect(defaultDayNightSchedule()).toEqual({ enabled: false, dayDesignId: null, nightDesignId: null, dayStart: '07:00', nightStart: '19:00' });
  });
});
