/**
 * Time service — one shared clock source for the editor, clock mode, utilities and alarms.
 * All values derive from the real system clock (Date.now). Nothing accumulates drift.
 * A single requestAnimationFrame scheduler wakes subscribers only when their cadence is due.
 */

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number;
  second: number;
  ms: number;
  weekday: number; // 0 = Sunday
  offsetMinutes: number; // offset from UTC in minutes
  tz: string;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(tz: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(tz);
  if (cached) return cached;
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  });
  formatterCache.set(tz, f);
  return f;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function resolveTimeZone(tz: string | undefined | null): string {
  if (!tz || tz === 'local') {
    return localTimeZone();
  }
  return tz;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Break a UTC instant into calendar fields in the given time zone. */
export function getZonedParts(instantMs: number, tz?: string | null): ZonedParts {
  const date = new Date(instantMs);
  const ms = ((instantMs % 1000) + 1000) % 1000;
  if (!tz || tz === 'local') {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
      ms,
      weekday: date.getDay(),
      offsetMinutes: -date.getTimezoneOffset(),
      tz: 'local',
    };
  }
  const zone = resolveTimeZone(tz);
  let map: Record<string, string> = {};
  try {
    const parts = zoneFormatter(zone).formatToParts(date);
    for (const p of parts) map[p.type] = p.value;
  } catch {
    // Unknown or unsupported zone: fall back to local time instead of crashing the render.
    return getZonedParts(instantMs, 'local');
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const second = Number(map.second);
  if (![year, month, day, hour, minute, second].every(Number.isFinite)) return getZonedParts(instantMs, 'local');
  const asUTC = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMinutes = Math.round((asUTC - Math.floor(instantMs / 1000) * 1000) / 60000);
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    ms,
    weekday: WEEKDAYS[map.weekday] ?? new Date(asUTC).getUTCDay(),
    offsetMinutes,
    tz: zone,
  };
}

/** UTC offset in minutes for a zone at a given instant (handles DST). */
export function zoneOffsetMinutes(tz: string, instantMs: number): number {
  return getZonedParts(instantMs, tz).offsetMinutes;
}

/** Convert a wall-clock time in a zone to a UTC instant (used by alarms, tests). */
export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, second: number, tz?: string | null): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  if (!tz || tz === 'local') {
    return new Date(year, month - 1, day, hour, minute, second).getTime();
  }
  const offset1 = zoneOffsetMinutes(tz, guess);
  let candidate = guess - offset1 * 60000;
  const offset2 = zoneOffsetMinutes(tz, candidate);
  if (offset2 !== offset1) candidate = guess - offset2 * 60000;
  return candidate;
}

export function formatUtcOffset(offsetMinutes: number, prefix = 'UTC'): string {
  if (offsetMinutes === 0) return `${prefix}+00:00`;
  const sign = offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${prefix}${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/* ---------------------------------- Scheduler ---------------------------------- */

type Listener = (now: number) => void;

interface Subscription {
  cb: Listener;
  interval: number;
  last: number;
  active: boolean;
}

export class TimeService {
  private subs = new Set<Subscription>();
  private raf: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private frameLimit = 60;
  private lastFrameAt = 0;
  private boundVisibility: (() => void) | null = null;
  private boundFocus: (() => void) | null = null;

  /** Real system time. Always recalculated, never incremented. */
  now(): number {
    return Date.now();
  }

  setFrameRateLimit(fps: number) {
    this.frameLimit = Math.max(15, Math.min(144, fps || 60));
  }

  get subscriberCount() {
    return this.subs.size;
  }

  /**
   * Subscribe with a cadence in milliseconds.
   * 16 = every animation frame; 1000 = at each second boundary; 60000 = each minute boundary.
   * Fast listeners (< 100 ms, such as milliseconds or smooth analog hands) use a frame loop.
   * Every normal listener uses one shared timer aligned to its next real boundary.
   */
  subscribe(cb: Listener, interval = 1000): () => void {
    const sub: Subscription = { cb, interval, last: -Infinity, active: true };
    this.subs.add(sub);
    // First call is deferred to the next frame for frame listeners; boundary listeners fire now.
    if (interval >= 100) {
      sub.last = Math.floor(this.now() / interval) * interval;
      try {
        cb(this.now());
      } catch (e) {
        console.error('time subscriber failed', e);
      }
    }
    this.ensureLoop();
    return () => {
      sub.active = false;
      this.subs.delete(sub);
      if (this.subs.size === 0) this.stop();
      else this.ensureLoop();
    };
  }

  /** Wake every subscriber immediately (e.g. after tab becomes visible or system resumes). */
  resync() {
    for (const s of this.subs) s.last = -Infinity;
    this.ensureLoop(true);
  }

  private isHidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  private hasFastSubscriber(): boolean {
    for (const s of this.subs) if (s.active && s.interval < 100) return true;
    return false;
  }

  private canRaf(): boolean {
    return typeof requestAnimationFrame === 'function';
  }

  private cancelTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private cancelRaf() {
    if (this.raf !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.raf);
    this.raf = null;
  }

  /** Milliseconds until the next boundary any timer subscriber needs. */
  private nextTimerDelay(now = Date.now()): number {
    let delay = 60_000;
    for (const s of this.subs) {
      if (!s.active) continue;
      const interval = Math.max(1, s.interval);
      if (s.last === -Infinity || now - s.last >= interval - 1) return 0;
      const next = Math.floor(now / interval) * interval + interval;
      delay = Math.min(delay, Math.max(1, next - now));
    }
    return Math.max(0, delay);
  }

  private ensureLoop(forceImmediate = false) {
    if (this.subs.size === 0) {
      this.stop();
      return;
    }
    if (this.isHidden()) {
      this.cancelTimer();
      this.cancelRaf();
      this.attachWakeListeners();
      return;
    }
    const fast = this.hasFastSubscriber() && this.canRaf();
    if (fast) {
      this.cancelTimer();
      if (this.raf === null) this.raf = requestAnimationFrame(this.frame);
      return;
    }
    this.cancelRaf();
    if (forceImmediate) this.cancelTimer();
    if (this.timer !== null) return;
    this.timer = setTimeout(this.onTimer, this.nextTimerDelay());
  }

  private attachWakeListeners() {
    if (typeof document === 'undefined' || this.boundVisibility) return;
    this.boundVisibility = () => {
      if (!this.isHidden()) this.resync();
    };
    document.addEventListener('visibilitychange', this.boundVisibility);
    this.boundFocus = () => this.resync();
    if (typeof window !== 'undefined') window.addEventListener('focus', this.boundFocus);
  }

  private fire(now: number) {
    for (const s of Array.from(this.subs)) {
      if (!s.active) continue;
      if (now - s.last >= s.interval - 1) {
        // Align to real boundaries so 1s ticks land on the second, not on the timer wake.
        s.last = s.interval >= 100 ? Math.floor(now / s.interval) * s.interval : now;
        try {
          s.cb(now);
        } catch (e) {
          console.error('time subscriber failed', e);
        }
      }
    }
  }

  private onTimer = () => {
    this.timer = null;
    if (this.subs.size === 0) {
      this.stop();
      return;
    }
    if (this.isHidden()) {
      this.ensureLoop();
      return;
    }
    if (this.hasFastSubscriber() && this.canRaf()) {
      this.ensureLoop();
      return;
    }
    this.fire(Date.now());
    this.ensureLoop();
  };

  private frame = (ts: number) => {
    this.raf = null;
    if (this.subs.size === 0) return;
    if (this.isHidden()) {
      this.ensureLoop();
      return;
    }
    if (!this.hasFastSubscriber()) {
      // The last frame-rate listener went away: switch to the shared boundary timer.
      this.ensureLoop();
      return;
    }
    const frameGap = 1000 / this.frameLimit;
    if (this.lastFrameAt && ts - this.lastFrameAt < frameGap - 1.5) {
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    this.lastFrameAt = ts;
    this.fire(Date.now());
    if (this.subs.size > 0 && !this.isHidden() && this.hasFastSubscriber()) {
      this.raf = requestAnimationFrame(this.frame);
    } else {
      this.ensureLoop();
    }
  };

  private stop() {
    this.cancelRaf();
    this.cancelTimer();
    if (this.boundVisibility && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundVisibility);
      this.boundVisibility = null;
    }
    if (this.boundFocus && typeof window !== 'undefined') {
      window.removeEventListener('focus', this.boundFocus);
      this.boundFocus = null;
    }
    this.boundFocus = null;
  }

  /** For tests: fire all due subscribers synchronously without rAF. */
  tickForTest(now: number) {
    for (const s of Array.from(this.subs)) {
      if (!s.active) continue;
      if (now - s.last >= s.interval - 1) {
        s.last = s.interval >= 100 ? Math.floor(now / s.interval) * s.interval : now;
        try {
          s.cb(now);
        } catch (e) {
          console.error('time subscriber failed', e);
        }
      }
    }
  }
}

export const timeService = new TimeService();
