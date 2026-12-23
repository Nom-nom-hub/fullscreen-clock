import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { defaultSettings, defaultNightDimmingSchedule, defaultScreenOffSchedule } from '../src/schema/defaults';
import type { DesignPlaylist } from '../src/schema/types';
import { buildSettings, deepMerge } from '../src/store/stateHydration';
import { selectPlaylistDesign } from '../src/services/playlist';
import type { MonitorLike } from '../src/services/monitors';
import {
  CARE_TICK_MS,
  PIXEL_SHIFT_INTERVAL_MS,
  PIXEL_SHIFT_PATH,
  careDisplayKey,
  careStatesEqual,
  dailyWindowSeconds,
  dimLayerOpacities,
  isDailyWindowActive,
  isScreenOffAt,
  nightDimLevelAt,
  nightDimmingForDisplay,
  nightDimmingPreview,
  pixelShiftOffset,
  pixelShiftSeed,
  pixelShiftStepIndex,
  resolveCare,
  sanitizeAlwaysOnCare,
  sanitizeNightDimming,
  sanitizeScreenOff,
  screenOffForDisplay,
} from '../src/services/alwaysOnCare';
import { TimeService } from '../src/clock/time';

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
afterEach(() => vi.useRealTimers());

const main: MonitorLike = { id: 0, name: 'Main', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0, key: 'display-a' };
const side: MonitorLike = { id: 1, name: 'Side', width: 2560, height: 1440, scaleFactor: 1, isPrimary: false, x: 1920, y: 0, key: 'display-b' };

const at = (h: number, m: number, s = 0, dayOffset = 0) => new Date(2026, 11, 23 + dayOffset, h, m, s, 0);
const dim = (patch: Partial<ReturnType<typeof defaultNightDimmingSchedule>> = {}) => ({ ...defaultNightDimmingSchedule(), enabled: true, ...patch });
const off = (patch: Partial<ReturnType<typeof defaultScreenOffSchedule>> = {}) => ({ ...defaultScreenOffSchedule(), enabled: true, ...patch });

function careSettings(patch: Partial<ReturnType<typeof defaultSettings>['care']> = {}) {
  return {
    ...defaultSettings().care,
    nightDimming: { primary: dim() },
    screenOff: { primary: off() },
    ...patch,
  };
}

describe('1.10.0 always-on care: schedules across midnight', () => {
  it('treats overnight screen off hours as active across midnight and off at the end', () => {
    const s = off({ start: '23:00', end: '07:00' });
    expect(dailyWindowSeconds('23:00', '07:00')).toBe(8 * 3600);
    expect(isDailyWindowActive(at(22, 59, 59), '23:00', '07:00')).toBe(false);
    expect(isDailyWindowActive(at(23, 0, 0), '23:00', '07:00')).toBe(true);
    expect(isDailyWindowActive(at(0, 0, 0), '23:00', '07:00')).toBe(true);
    expect(isDailyWindowActive(at(3, 30, 0), '23:00', '07:00')).toBe(true);
    expect(isDailyWindowActive(at(6, 59, 59), '23:00', '07:00')).toBe(true);
    expect(isDailyWindowActive(at(7, 0, 0), '23:00', '07:00')).toBe(false);
    expect(isDailyWindowActive(at(12, 0, 0), '23:00', '07:00')).toBe(false);
    expect(isScreenOffAt(at(2, 0, 0), s)).toBe(true);
    expect(isScreenOffAt(at(9, 0, 0), s)).toBe(false);
    // Disabled and zero-length windows never blank the screen.
    expect(isScreenOffAt(at(2, 0, 0), { ...s, enabled: false })).toBe(false);
    expect(isScreenOffAt(at(2, 0, 0), { ...s, start: '12:00', end: '12:00' })).toBe(false);
    // Daytime windows also work.
    expect(isDailyWindowActive(at(9, 0, 0), '09:00', '17:00')).toBe(true);
    expect(isDailyWindowActive(at(17, 0, 0), '09:00', '17:00')).toBe(false);
  });

  it('picks the schedule for the right display with legacy and primary fallbacks', () => {
    expect(careDisplayKey(main, 1)).toBe('primary');
    expect(careDisplayKey(main, 2)).toBe('display-a');
    expect(careDisplayKey(side, 2)).toBe('display-b');
    const care = careSettings({
      nightDimming: {
        primary: dim({ start: '21:00' }),
        'display-b': dim({ start: '23:30', end: '06:30', amount: 0.4 }),
      },
      screenOff: {
        'display-a': off({ start: '22:00', end: '06:00' }),
      },
    });
    expect(nightDimmingForDisplay(care, 'display-b').start).toBe('23:30');
    expect(nightDimmingForDisplay(care, 'display-a').start).toBe('21:00'); // falls back to primary
    expect(nightDimmingForDisplay(care, 'missing', 1).start).toBe('21:00');
    expect(screenOffForDisplay(care, 'display-a').start).toBe('22:00');
    expect(screenOffForDisplay(care, 'display-b').start).toBe('23:00'); // default when none saved
    // Unknown display keys never crash and resolve to safe defaults.
    expect(sanitizeAlwaysOnCare('nope').pixelShift).toEqual({ enabled: true, amount: 6 });
    expect(sanitizeNightDimming(null)).toEqual(defaultNightDimmingSchedule());
    expect(sanitizeScreenOff(null)).toEqual(defaultScreenOffSchedule());
  });
});

describe('1.10.0 always-on care: night dimming ramp maths', () => {
  it('ramps smoothly in after start, holds at full night, and ramps out before end', () => {
    const s = dim({ start: '22:00', end: '07:00', rampMinutes: 10, amount: 0.6, warmth: 0.8 });
    expect(nightDimLevelAt(at(21, 59, 0), s)).toBe(0);
    expect(nightDimLevelAt(at(22, 0, 0), s)).toBe(0);
    expect(nightDimLevelAt(at(22, 5, 0), s)).toBeCloseTo(0.5, 5);
    expect(nightDimLevelAt(at(22, 10, 0), s)).toBeCloseTo(1, 5);
    expect(nightDimLevelAt(at(3, 0, 0), s)).toBeCloseTo(1, 5);
    expect(nightDimLevelAt(at(6, 50, 0), s)).toBeCloseTo(1, 5);
    expect(nightDimLevelAt(at(6, 55, 0), s)).toBeCloseTo(0.5, 5);
    expect(nightDimLevelAt(at(6, 59, 59), s)).toBeGreaterThan(0);
    expect(nightDimLevelAt(at(7, 0, 0), s)).toBe(0);
    expect(nightDimLevelAt(at(12, 0, 0), s)).toBe(0);
    expect(dimLayerOpacities(0.5, s)).toEqual({ dimOpacity: 0.3, warmthOpacity: 0.22 });
    expect(dimLayerOpacities(1, s)).toEqual({ dimOpacity: 0.6, warmthOpacity: 0.44 });
    expect(dimLayerOpacities(0, s)).toEqual({ dimOpacity: 0, warmthOpacity: 0 });
  });

  it('clamps the ramp to half of a short window and handles disabled or equal times', () => {
    const short = dim({ start: '10:00', end: '10:02', rampMinutes: 10, amount: 0.5, warmth: 0.5 });
    // Window is 120 s, so the ramp is clamped to 60 s on each side.
    expect(nightDimLevelAt(at(10, 0, 30), short)).toBeCloseTo(0.5, 5);
    expect(nightDimLevelAt(at(10, 1, 0), short)).toBeCloseTo(1, 5);
    expect(nightDimLevelAt(at(10, 1, 30), short)).toBeCloseTo(0.5, 5);
    expect(nightDimLevelAt(at(10, 2, 0), short)).toBe(0);
    expect(nightDimLevelAt(at(23, 0, 0), { ...short, rampMinutes: 0 })).toBe(0);
    expect(nightDimLevelAt(at(10, 0, 30), { ...short, rampMinutes: 0 })).toBe(1);
    expect(nightDimLevelAt(at(23, 0, 0), { ...short, enabled: false })).toBe(0);
    expect(nightDimLevelAt(at(12, 0, 0), { ...short, start: '12:00', end: '12:00' })).toBe(0);
  });

  it('offers the full target effect as an editor preview regardless of time or enabled state', () => {
    const preview = nightDimmingPreview({ ...defaultNightDimmingSchedule(), enabled: false, amount: 0.55, warmth: 0.6 });
    expect(preview.percent).toBe(55);
    expect(preview.warmthPercent).toBe(60);
    expect(preview.dimOpacity).toBeCloseTo(0.55, 3);
    expect(preview.warmthOpacity).toBeCloseTo(0.33, 3);
  });
});

describe('1.10.0 always-on care: pixel shift cycle', () => {
  it('steps once a minute around a bounded eight-step loop', () => {
    expect(PIXEL_SHIFT_PATH).toHaveLength(8);
    const base = at(12, 0, 0).getTime();
    expect(pixelShiftStepIndex(base, 0)).toBe(pixelShiftStepIndex(base + PIXEL_SHIFT_INTERVAL_MS - 1, 0));
    expect(pixelShiftStepIndex(base + PIXEL_SHIFT_INTERVAL_MS, 0)).toBe((pixelShiftStepIndex(base, 0) + 1) % 8);
    const seen = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const p = pixelShiftOffset(base + i * PIXEL_SHIFT_INTERVAL_MS, 6, 0);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(6);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(6);
      seen.add(`${p.x},${p.y}`);
    }
    expect(seen.size).toBe(8);
    // After eight minutes the cycle repeats exactly.
    expect(pixelShiftOffset(base + 8 * PIXEL_SHIFT_INTERVAL_MS, 6, 0)).toEqual(pixelShiftOffset(base, 6, 0));
    // Amount scales the offset; zero amount or disabled care parks the clock.
    expect(pixelShiftOffset(base + PIXEL_SHIFT_INTERVAL_MS, 10, 0).x).toBe(pixelShiftOffset(base + PIXEL_SHIFT_INTERVAL_MS, 5, 0).x * 2);
    expect(pixelShiftOffset(base + PIXEL_SHIFT_INTERVAL_MS, 0, 0)).toEqual({ x: 0, y: 0 });
  });

  it('gives each display an independent phase and stops shifting while the screen is off', () => {
    expect(pixelShiftSeed('display-a')).not.toBe(pixelShiftSeed('display-b'));
    const now = at(12, 0, 0).getTime();
    const a = resolveCare(careSettings({ screenOff: {} }), now, { displayKey: 'display-a' });
    const b = resolveCare(careSettings({ screenOff: {} }), now, { displayKey: 'display-b' });
    expect(a.pixelShiftActive).toBe(true);
    expect(b.pixelShiftActive).toBe(true);
    expect(a.pixelShift).not.toEqual(b.pixelShift);
    const disabled = resolveCare(careSettings({ pixelShift: { enabled: false, amount: 6 }, screenOff: {} }), now, { displayKey: 'display-a' });
    expect(disabled.pixelShiftActive).toBe(false);
    expect(disabled.pixelShift).toEqual({ x: 0, y: 0 });
    const sleeping = resolveCare(careSettings({ screenOff: { primary: off({ start: '00:00', end: '23:59' }) } }), now, { displayKey: 'display-a' });
    expect(sleeping.screenOffActive).toBe(true);
    expect(sleeping.pixelShiftActive).toBe(false);
    expect(sleeping.pixelShift).toEqual({ x: 0, y: 0 });
  });
});

describe('1.10.0 always-on care: wake from sleep and fake clock', () => {
  it('re-evaluates dimming and screen off after a clock jump instead of holding stale state', () => {
    vi.useFakeTimers();
    const care = careSettings({
      pixelShift: { enabled: true, amount: 6 },
      nightDimming: { primary: dim({ start: '22:00', end: '07:00', rampMinutes: 10, amount: 0.6, warmth: 0.8 }) },
      screenOff: { primary: off({ start: '23:00', end: '07:00' }) },
    });
    vi.setSystemTime(at(21, 55));
    const before = resolveCare(care, Date.now(), { displayKey: 'primary' });
    expect(before.dimOpacity).toBe(0);
    expect(before.screenOffActive).toBe(false);
    expect(before.pixelShiftActive).toBe(true);

    vi.setSystemTime(at(22, 5));
    const ramping = resolveCare(care, Date.now(), { displayKey: 'primary' });
    expect(ramping.dimLevel).toBeCloseTo(0.5, 5);
    expect(ramping.dimOpacity).toBeCloseTo(0.3, 5);
    expect(ramping.screenOffActive).toBe(false);

    vi.setSystemTime(at(23, 30));
    const overnight = resolveCare(care, Date.now(), { displayKey: 'primary' });
    expect(overnight.screenOffActive).toBe(true);
    expect(overnight.dimOpacity).toBe(0);
    expect(overnight.pixelShift).toEqual({ x: 0, y: 0 });

    // Machine slept through the morning: the same settings must now show a bright, un-dimmed clock.
    vi.setSystemTime(at(7, 30, 0, 1));
    const afterWake = resolveCare(care, Date.now(), { displayKey: 'primary' });
    expect(afterWake.screenOffActive).toBe(false);
    expect(afterWake.dimLevel).toBe(0);
    expect(afterWake.dimOpacity).toBe(0);
    expect(afterWake.warmthOpacity).toBe(0);
    expect(afterWake.pixelShiftActive).toBe(true);
    expect(careStatesEqual(overnight, afterWake)).toBe(false);
    expect(careStatesEqual(afterWake, resolveCare(care, Date.now(), { displayKey: 'primary' }))).toBe(true);
  });

  it('wakes time subscribers at once on resync and polls care on a light 5-second boundary', async () => {
    expect(CARE_TICK_MS).toBe(5_000);
    vi.useFakeTimers();
    vi.setSystemTime(at(21, 0));
    const svc = new TimeService();
    const seen: number[] = [];
    const un = svc.subscribe((n) => seen.push(n), 60_000);
    expect(seen).toHaveLength(1);
    // Simulate a long sleep: wall clock jumps past several boundaries while timers were frozen.
    vi.setSystemTime(at(23, 30));
    svc.resync();
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen[seen.length - 1]).toBe(at(23, 30).getTime());
    un();
    svc.tickForTest(at(23, 31).getTime());
    expect(seen[seen.length - 1]).toBe(at(23, 30).getTime());
  });

  it('keeps a rotating playlist on its wall-clock slot across a sleep jump', () => {
    const playlist: DesignPlaylist = {
      schemaVersion: 1,
      id: 'pl-sleep',
      name: 'Sleep test',
      shape: 'rotate',
      designIds: ['a', 'b', 'c'],
      rotateMinutes: 10,
      dayWindows: [],
      resumeDesignId: null,
      resumeAt: null,
      createdAt: at(8, 0).toISOString(),
      updatedAt: at(8, 0).toISOString(),
    };
    const before = selectPlaylistDesign(playlist, at(22, 55).getTime(), () => true)!;
    expect(before.designId).toBe('c');
    expect(before.nextChangeAt).toBe(at(23, 0).getTime());
    const afterWake = selectPlaylistDesign(playlist, at(7, 30, 0, 1).getTime(), () => true)!;
    // 22:55 is 5 minutes into a ten-minute slot (slot index 89); 07:30 the next day is index 141 (mod 3 = 0).
    expect(afterWake.designId).toBe('a');
    expect(afterWake.nextChangeAt).toBe(at(7, 40, 0, 1).getTime());
  });
});

describe('1.10.0 always-on care: settings sanitize and persistence', () => {
  it('clamps and cleans imported care settings', () => {
    const clean = sanitizeAlwaysOnCare({
      pixelShift: { enabled: false, amount: 999 },
      nightDimming: {
        primary: { enabled: true, start: '99:99', end: '06:45', amount: 5, rampMinutes: 500, warmth: -3 },
        junk: 'nope',
      },
      screenOff: {
        primary: { enabled: 'yes', start: '23:15', end: 'nope' },
      },
    });
    expect(clean.pixelShift).toEqual({ enabled: false, amount: 20 });
    expect(clean.nightDimming.primary).toEqual({
      enabled: true,
      start: '22:00',
      end: '06:45',
      amount: 0.9,
      rampMinutes: 60,
      warmth: 0,
    });
    expect(clean.nightDimming.junk).toBeUndefined();
    expect(clean.screenOff.primary).toEqual({ enabled: false, start: '23:15', end: '07:00' });
    // Stored maps replace the defaults; missing entries use the defaults, never stale merged keys.
    const merged = buildSettings({
      care: { nightDimming: { 'display-b': { enabled: true, start: '21:30', end: '05:30', amount: 0.4, rampMinutes: 5, warmth: 0.2 } } },
    });
    expect(merged.care.pixelShift).toEqual({ enabled: true, amount: 6 });
    expect(Object.keys(merged.care.nightDimming)).toEqual(['display-b']);
    expect(merged.care.nightDimming.primary).toBeUndefined();
    expect((deepMerge({ care: { nightDimming: { primary: dim() } } }, { care: { nightDimming: {} } }) as { care: { nightDimming: Record<string, unknown> } }).care.nightDimming).toEqual({});
  });

  it('survives an app restart with pixel shift, dimming and screen off values intact', async () => {
    mem.clear();
    const s1 = new AppStore();
    await s1.init();
    expect(s1.state.settings.care.pixelShift).toEqual({ enabled: true, amount: 6 });
    s1.updateSettings({
      care: {
        pixelShift: { enabled: false, amount: 9 },
        nightDimming: {
          primary: { enabled: true, start: '22:30', end: '06:45', amount: 0.65, rampMinutes: 12, warmth: 0.7 },
          'display-b': { enabled: true, start: '23:45', end: '05:15', amount: 0.35, rampMinutes: 20, warmth: 0.4 },
        },
        screenOff: {
          primary: { enabled: true, start: '23:15', end: '06:30' },
          'display-b': { enabled: false, start: '00:00', end: '07:00' },
        },
      },
    });
    await s1.persistNow();
    const s2 = new AppStore();
    await s2.init();
    expect(s2.state.settings.care).toEqual({
      pixelShift: { enabled: false, amount: 9 },
      nightDimming: {
        primary: { enabled: true, start: '22:30', end: '06:45', amount: 0.65, rampMinutes: 12, warmth: 0.7 },
        'display-b': { enabled: true, start: '23:45', end: '05:15', amount: 0.35, rampMinutes: 20, warmth: 0.4 },
      },
      screenOff: {
        primary: { enabled: true, start: '23:15', end: '06:30' },
        'display-b': { enabled: false, start: '00:00', end: '07:00' },
      },
    });
  });
});
