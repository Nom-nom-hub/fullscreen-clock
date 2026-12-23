/**
 * Always-on care: pixel shift, night dimming and screen off hours.
 * Pure functions so schedules, ramps, shifts and wake re-evaluation can be tested with a fake clock.
 */
import type {
  AlwaysOnCareSettings,
  NightDimmingSchedule,
  PixelShiftSettings,
  ScreenOffSchedule,
} from '../schema/types';
import {
  defaultNightDimmingSchedule,
  defaultPixelShiftSettings,
  defaultScreenOffSchedule,
} from '../schema/defaults';
import { monitorKey, type MonitorLike } from './monitors';

export const CARE_TICK_MS = 5_000;
export const PIXEL_SHIFT_INTERVAL_MS = 60_000;
export const PIXEL_SHIFT_MIN = 2;
export const PIXEL_SHIFT_MAX = 20;
export const NIGHT_RAMP_MAX_MINUTES = 60;
export const WARMTH_MAX_ALPHA = 0.55;
/** Any input shows the clock during screen off hours; it goes black again after this quiet time. */
export const SCREEN_OFF_PEEK_MS = 60_000;

const DEFAULT_TIME = '00:00';
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const finite = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Parse strict local HH:MM into minutes after midnight, or null when invalid. */
export function parseCareTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function cleanTime(value: unknown, fallback: string): string {
  return parseCareTime(value) !== null ? String(value).trim() : fallback;
}

function timeSeconds(value: unknown, fallback: string): number {
  const parsed = parseCareTime(value);
  return (parsed !== null ? parsed : (parseCareTime(fallback) ?? 0)) * 60;
}

export function sanitizePixelShift(raw: unknown): PixelShiftSettings {
  const base = defaultPixelShiftSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : base.enabled,
    amount: Math.round(clamp(finite(o.amount, base.amount), PIXEL_SHIFT_MIN, PIXEL_SHIFT_MAX)),
  };
}

export function sanitizeNightDimming(raw: unknown): NightDimmingSchedule {
  const base = defaultNightDimmingSchedule();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : base.enabled,
    start: cleanTime(o.start, base.start),
    end: cleanTime(o.end, base.end),
    amount: Math.round(clamp(finite(o.amount, base.amount), 0.1, 0.9) * 100) / 100,
    rampMinutes: Math.round(clamp(finite(o.rampMinutes, base.rampMinutes), 0, NIGHT_RAMP_MAX_MINUTES)),
    warmth: Math.round(clamp(finite(o.warmth, base.warmth), 0, 1) * 100) / 100,
  };
}

export function sanitizeScreenOff(raw: unknown): ScreenOffSchedule {
  const base = defaultScreenOffSchedule();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : base.enabled,
    start: cleanTime(o.start, base.start),
    end: cleanTime(o.end, base.end),
  };
}

/** Clean the whole Always-on care settings object, dropping invalid map entries. */
export function sanitizeAlwaysOnCare(raw: unknown): AlwaysOnCareSettings {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const nightDimming: Record<string, NightDimmingSchedule> = {};
  const screenOff: Record<string, ScreenOffSchedule> = {};
  if (src.nightDimming && typeof src.nightDimming === 'object' && !Array.isArray(src.nightDimming)) {
    for (const [key, value] of Object.entries(src.nightDimming as Record<string, unknown>)) {
      if (!key || key.length > 160 || !value || typeof value !== 'object' || Array.isArray(value)) continue;
      nightDimming[key] = sanitizeNightDimming(value);
    }
  }
  if (src.screenOff && typeof src.screenOff === 'object' && !Array.isArray(src.screenOff)) {
    for (const [key, value] of Object.entries(src.screenOff as Record<string, unknown>)) {
      if (!key || key.length > 160 || !value || typeof value !== 'object' || Array.isArray(value)) continue;
      screenOff[key] = sanitizeScreenOff(value);
    }
  }
  return {
    pixelShift: sanitizePixelShift(src.pixelShift),
    nightDimming,
    screenOff,
  };
}

/** Schedule storage key. One display uses 'primary'; multiple displays use the stable display identity. */
export function careDisplayKey(monitor: MonitorLike, totalMonitors: number): string {
  return totalMonitors <= 1 ? 'primary' : monitorKey(monitor);
}

function pickForDisplay<T>(map: Record<string, T> | undefined, displayKey: string, monitorId?: number | null): T | undefined {
  if (!map || typeof map !== 'object') return undefined;
  const key = displayKey || 'primary';
  return map[key]
    ?? (monitorId !== null && monitorId !== undefined ? map[String(monitorId)] : undefined)
    ?? map.primary;
}

export function nightDimmingForDisplay(
  care: AlwaysOnCareSettings | undefined,
  displayKey: string,
  monitorId?: number | null,
): NightDimmingSchedule {
  return sanitizeNightDimming(pickForDisplay(care?.nightDimming, displayKey, monitorId));
}

export function screenOffForDisplay(
  care: AlwaysOnCareSettings | undefined,
  displayKey: string,
  monitorId?: number | null,
): ScreenOffSchedule {
  return sanitizeScreenOff(pickForDisplay(care?.screenOff, displayKey, monitorId));
}

/** Local seconds after midnight for a date or epoch milliseconds. */
export function localSecondsOfDay(now: Date | number): number {
  const d = typeof now === 'number' ? new Date(now) : now;
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
}

/**
 * True when a local time is inside a daily HH:MM window. Start is inclusive, end is exclusive.
 * Windows that wrap past midnight (23:00 to 07:00) work the same way. Equal start and end is empty.
 */
export function isDailyWindowActive(now: Date | number, start: string, end: string): boolean {
  const startSec = timeSeconds(start, DEFAULT_TIME);
  const endSec = timeSeconds(end, DEFAULT_TIME);
  if (startSec === endSec) return false;
  const nowSec = localSecondsOfDay(now);
  if (startSec < endSec) return nowSec >= startSec && nowSec < endSec;
  return nowSec >= startSec || nowSec < endSec;
}

/** Length in seconds of a daily window, or 0 when the times are equal/invalid. */
export function dailyWindowSeconds(start: string, end: string): number {
  const startSec = timeSeconds(start, DEFAULT_TIME);
  const endSec = timeSeconds(end, DEFAULT_TIME);
  if (startSec === endSec) return 0;
  return (endSec - startSec + 86_400) % 86_400;
}

/**
 * Night dimming ramp level from 0 (day) to 1 (full night).
 * The level rises from 0 at start over rampMinutes, stays at 1, then falls to 0 at end.
 * The ramp is clamped to half the night window, so short windows still reach full night.
 */
export function nightDimLevelAt(now: Date | number, schedule: NightDimmingSchedule): number {
  if (!schedule.enabled) return 0;
  const startSec = timeSeconds(schedule.start, DEFAULT_TIME);
  const endSec = timeSeconds(schedule.end, DEFAULT_TIME);
  if (startSec === endSec) return 0;
  const total = (endSec - startSec + 86_400) % 86_400;
  const nowSec = localSecondsOfDay(now);
  const pos = (nowSec - startSec + 86_400) % 86_400;
  if (pos >= total) return 0;
  const ramp = clamp(Math.max(0, finite(schedule.rampMinutes, 0)) * 60, 0, total / 2);
  if (ramp <= 0) return 1;
  if (pos < ramp) return clamp(pos / ramp, 0, 1);
  if (pos > total - ramp) return clamp((total - pos) / ramp, 0, 1);
  return 1;
}

/** Opacity values for the dim and warm layers at a ramp level. */
export function dimLayerOpacities(level: number, schedule: NightDimmingSchedule): { dimOpacity: number; warmthOpacity: number } {
  const l = clamp(finite(level, 0), 0, 1);
  return {
    dimOpacity: Math.round(l * clamp(schedule.amount, 0, 0.9) * 1000) / 1000,
    warmthOpacity: Math.round(l * clamp(schedule.warmth, 0, 1) * WARMTH_MAX_ALPHA * 1000) / 1000,
  };
}

export function isScreenOffAt(now: Date | number, schedule: ScreenOffSchedule): boolean {
  if (!schedule.enabled) return false;
  return isDailyWindowActive(now, schedule.start, schedule.end);
}

/** Full-strength preview values for the editor, independent of the current time or enabled flag. */
export function nightDimmingPreview(schedule: NightDimmingSchedule): {
  dimOpacity: number;
  warmthOpacity: number;
  percent: number;
  warmthPercent: number;
  schedule: NightDimmingSchedule;
} {
  const s = sanitizeNightDimming(schedule);
  const { dimOpacity, warmthOpacity } = dimLayerOpacities(1, s);
  return {
    dimOpacity,
    warmthOpacity,
    percent: Math.round(s.amount * 100),
    warmthPercent: Math.round(s.warmth * 100),
    schedule: s,
  };
}

/** Eight-step shift path: a small stepped loop around the centre. */
export const PIXEL_SHIFT_PATH: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
];

/** Stable phase (0..7) for a display key, so each monitor shifts independently. */
export function pixelShiftSeed(displayKey: string): number {
  let hash = 5381;
  for (let i = 0; i < displayKey.length; i++) hash = ((hash << 5) + hash + displayKey.charCodeAt(i)) | 0;
  return Math.abs(hash) % PIXEL_SHIFT_PATH.length;
}

export function pixelShiftStepIndex(now: Date | number, seed = 0): number {
  const ms = typeof now === 'number' ? now : now.getTime();
  const minute = Math.floor((Number.isFinite(ms) ? ms : 0) / PIXEL_SHIFT_INTERVAL_MS);
  const len = PIXEL_SHIFT_PATH.length;
  return (((minute + Math.round(finite(seed, 0))) % len) + len) % len;
}

/** Whole-clock pixel offset for the current minute. Stepped once per minute, never continuous. */
export function pixelShiftOffset(now: Date | number, amount: number, seed = 0): { x: number; y: number } {
  const px = Math.round(clamp(finite(amount, 0), 0, PIXEL_SHIFT_MAX));
  if (px <= 0) return { x: 0, y: 0 };
  const [sx, sy] = PIXEL_SHIFT_PATH[pixelShiftStepIndex(now, seed)];
  return { x: sx * px, y: sy * px };
}

export interface ResolvedCare {
  displayKey: string;
  pixelShift: { x: number; y: number };
  pixelShiftActive: boolean;
  nightDimming: NightDimmingSchedule;
  screenOff: ScreenOffSchedule;
  /** 0..1 ramp level, 0 outside the night window or when dimming is off. */
  dimLevel: number;
  /** Black overlay opacity at the current ramp level. */
  dimOpacity: number;
  /** Warm multiply-layer opacity at the current ramp level. */
  warmthOpacity: number;
  /** True while the screen off window is active (clock should be black). */
  screenOffActive: boolean;
}

export interface ResolveCareOptions {
  displayKey?: string | null;
  monitorId?: number | null;
  /** Key used to pick the independent pixel shift phase. Defaults to displayKey. */
  seedKey?: string | null;
}

/** Evaluate every care feature for one display at one instant. Pure; safe to call after a wake. */
export function resolveCare(care: AlwaysOnCareSettings | undefined, now: Date | number, opts: ResolveCareOptions = {}): ResolvedCare {
  const clean = sanitizeAlwaysOnCare(care);
  const displayKey = opts.displayKey && opts.displayKey.trim() ? opts.displayKey.trim().slice(0, 160) : 'primary';
  const nightDimming = nightDimmingForDisplay(clean, displayKey, opts.monitorId ?? null);
  const screenOff = screenOffForDisplay(clean, displayKey, opts.monitorId ?? null);
  const screenOffActive = isScreenOffAt(now, screenOff);
  const dimLevel = screenOffActive ? 0 : nightDimLevelAt(now, nightDimming);
  const { dimOpacity, warmthOpacity } = dimLayerOpacities(dimLevel, nightDimming);
  const pixelShiftActive = clean.pixelShift.enabled && !screenOffActive;
  const offset = pixelShiftActive
    ? pixelShiftOffset(now, clean.pixelShift.amount, pixelShiftSeed(opts.seedKey ?? displayKey))
    : { x: 0, y: 0 };
  return {
    displayKey,
    pixelShift: offset,
    pixelShiftActive,
    nightDimming,
    screenOff,
    dimLevel,
    dimOpacity,
    warmthOpacity,
    screenOffActive,
  };
}

/** Compare two resolved care states so a clock only re-renders when something visible changed. */
export function careStatesEqual(a: ResolvedCare, b: ResolvedCare): boolean {
  return a.displayKey === b.displayKey
    && a.pixelShift.x === b.pixelShift.x
    && a.pixelShift.y === b.pixelShift.y
    && a.pixelShiftActive === b.pixelShiftActive
    && Math.abs(a.dimLevel - b.dimLevel) < 0.0005
    && Math.abs(a.dimOpacity - b.dimOpacity) < 0.0005
    && Math.abs(a.warmthOpacity - b.warmthOpacity) < 0.0005
    && a.screenOffActive === b.screenOffActive;
}

export function careOverlayStyle(dimOpacity: number, warmthOpacity: number): { dimOpacity: number; warmthOpacity: number } {
  return {
    dimOpacity: clamp(finite(dimOpacity, 0), 0, 1),
    warmthOpacity: clamp(finite(warmthOpacity, 0), 0, 1),
  };
}
