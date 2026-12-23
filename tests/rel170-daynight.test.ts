import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../src/schema/defaults';
import type { DayNightSchedule, Settings } from '../src/schema/types';
import {
  dayNightKey,
  defaultDayNightSchedule,
  effectiveDesignForMonitor,
  msUntilMinuteBoundary,
  planClockWindowScheduleUpdates,
} from '../src/services/dayNight';
import { scheduledDesignForScreensaver } from '../src/services/screensaver';

const single = { id: 0, name: 'This display', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0, key: 'display-a' };
const second = { id: 1, name: 'Second display', width: 2560, height: 1440, scaleFactor: 1, isPrimary: false, x: 1920, y: 0, key: 'display-b' };

function schedule(patch: Partial<DayNightSchedule> = {}): DayNightSchedule {
  return { ...defaultDayNightSchedule(), enabled: true, dayDesignId: 'day', nightDesignId: 'night', dayStart: '07:00', nightStart: '19:00', ...patch };
}

function settingsWithDayNight(map: Record<string, DayNightSchedule>, patch: Partial<Settings> = {}): Settings {
  const s = defaultSettings();
  s.monitors.dayNight = map;
  return { ...s, ...patch, monitors: { ...s.monitors, ...(patch.monitors ?? {}) } };
}

describe('1.7.0 day/night switching rules', () => {
  it('debounces to the next whole-minute boundary', () => {
    expect(msUntilMinuteBoundary(new Date(2026, 5, 15, 12, 0, 0, 0).getTime())).toBe(60_000);
    expect(msUntilMinuteBoundary(new Date(2026, 5, 15, 12, 0, 30, 0).getTime())).toBe(30_000);
    expect(msUntilMinuteBoundary(new Date(2026, 5, 15, 12, 0, 59, 999).getTime())).toBe(1);
    expect(msUntilMinuteBoundary(Number.NaN)).toBe(60_000);
  });

  it('plans in-place updates for several windows and keeps each window tone and top state', () => {
    const s = settingsWithDayNight({ [dayNightKey(single, 2)]: schedule() });
    s.monitors.assignments = { 'display-b': 'night' };
    const windows = [
      { label: 'clock-1', designId: 'day', monitorId: 0, theme: 'light' as const, alwaysOnTop: true },
      { label: 'clock-2', designId: 'day', monitorId: 1, theme: 'auto' as const, alwaysOnTop: false },
      { label: 'clock-3', designId: 'night', monitorId: 1, theme: null, alwaysOnTop: false },
    ];
    const updates = planClockWindowScheduleUpdates(windows, [single, second], s, new Date(2026, 5, 15, 19, 0, 5), (id) => id === 'day' || id === 'night');
    expect(updates).toEqual([
      { label: 'clock-1', designId: 'night', monitorId: 0, theme: 'light', alwaysOnTop: true, screensaver: false },
    ]);
    // Applying the update and planning again is a no-op: no window is reopened twice.
    const after = windows.map((w) => (w.label === 'clock-1' ? { ...w, designId: 'night' } : w));
    expect(planClockWindowScheduleUpdates(after, [single, second], s, new Date(2026, 5, 15, 19, 0, 6), () => true)).toEqual([]);
  });

  it('plans the same scheduled design for a window opened during the switch', () => {
    const s = settingsWithDayNight({ [dayNightKey(single, 1)]: schedule() });
    const now = new Date(2026, 5, 15, 19, 0, 5);
    const existing = planClockWindowScheduleUpdates(
      [{ label: 'clock-1', designId: 'day', monitorId: 0, theme: 'dark', alwaysOnTop: false }],
      [single],
      s,
      now,
      (id) => id === 'day' || id === 'night',
    );
    // A window opened while the first pass runs resolves against the same schedule at the same time.
    const openedId = effectiveDesignForMonitor({
      monitor: single,
      totalMonitors: 1,
      schedules: s.monitors.dayNight,
      assignments: s.monitors.assignments,
      defaultDesignId: s.defaultDesignId,
      requestedDesignId: 'day',
      now,
      designExists: (id) => id === 'day' || id === 'night',
    });
    expect(existing).toHaveLength(1);
    expect(openedId).toBe('night');
    expect(existing[0].designId).toBe(openedId);
  });
});

describe('1.7.0 defect regression: fallback screensaver follows the primary display assignment', () => {
  it('uses the assigned design when no day/night schedule is active', () => {
    const s = defaultSettings();
    s.defaultDesignId = 'default-id';
    s.monitors.assignments = { 'display-a': 'assigned-id' };
    s.monitors.dayNight = {};
    expect(scheduledDesignForScreensaver([single], s, new Date(2026, 5, 15, 12, 0), (id) => ['default-id', 'assigned-id'].includes(id))).toBe('assigned-id');
  });

  it('still lets an active schedule win over the assignment', () => {
    const s = settingsWithDayNight({ primary: schedule({ dayDesignId: 'day-id', nightDesignId: 'night-id' }) });
    s.defaultDesignId = 'default-id';
    s.monitors.assignments = { 'display-a': 'assigned-id' };
    expect(scheduledDesignForScreensaver([single], s, new Date(2026, 5, 15, 12, 0), () => true)).toBe('day-id');
    expect(scheduledDesignForScreensaver([single], s, new Date(2026, 5, 15, 20, 0), () => true)).toBe('night-id');
  });
});
