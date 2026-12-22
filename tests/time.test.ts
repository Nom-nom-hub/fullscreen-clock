import { describe, expect, it, vi } from 'vitest';
import {
  TimeService,
  formatUtcOffset,
  getZonedParts,
  isValidTimeZone,
  resolveTimeZone,
  zoneOffsetMinutes,
  zonedTimeToUtc,
} from '../src/clock/time';

describe('timezone-aware time parts', () => {
  it('breaks a UTC instant into calendar fields in UTC', () => {
    const p = getZonedParts(Date.parse('2026-01-15T12:00:00.250Z'), 'UTC');
    expect(p).toMatchObject({ year: 2026, month: 1, day: 15, hour: 12, minute: 0, second: 0, ms: 250, weekday: 4, offsetMinutes: 0 });
  });

  it('handles half-hour and negative offsets', () => {
    expect(getZonedParts(Date.parse('2026-01-15T12:00:00Z'), 'Asia/Kolkata')).toMatchObject({ hour: 17, minute: 30, offsetMinutes: 330 });
    expect(getZonedParts(Date.parse('2026-01-15T12:00:00Z'), 'Asia/Tokyo')).toMatchObject({ hour: 21, day: 15, offsetMinutes: 540 });
    expect(getZonedParts(Date.parse('2026-01-15T02:00:00Z'), 'Pacific/Auckland')).toMatchObject({ hour: 15, day: 15 });
  });

  it('applies daylight saving rules (northern hemisphere)', () => {
    // New York: EST (UTC-5) in January, EDT (UTC-4) in July
    expect(getZonedParts(Date.parse('2026-01-15T12:00:00Z'), 'America/New_York')).toMatchObject({ hour: 7, offsetMinutes: -300 });
    expect(getZonedParts(Date.parse('2026-07-15T12:00:00Z'), 'America/New_York')).toMatchObject({ hour: 8, offsetMinutes: -240 });
    // London: GMT in January, BST in July
    expect(getZonedParts(Date.parse('2026-01-15T12:00:00Z'), 'Europe/London').offsetMinutes).toBe(0);
    expect(getZonedParts(Date.parse('2026-07-15T12:00:00Z'), 'Europe/London')).toMatchObject({ hour: 13, offsetMinutes: 60 });
    // Sydney: AEDT in January (UTC+11), AEST in July (UTC+10)
    expect(getZonedParts(Date.parse('2026-01-15T12:00:00Z'), 'Australia/Sydney').offsetMinutes).toBe(660);
    expect(getZonedParts(Date.parse('2026-07-15T12:00:00Z'), 'Australia/Sydney').offsetMinutes).toBe(600);
  });

  it('handles the last instant before and the first after a DST change', () => {
    // US spring forward 2026-03-08 07:00 UTC: 01:59:59 EST -> 03:00:00 EDT
    const before = getZonedParts(Date.parse('2026-03-08T06:59:59Z'), 'America/New_York');
    const after = getZonedParts(Date.parse('2026-03-08T07:00:00Z'), 'America/New_York');
    expect(before).toMatchObject({ hour: 1, minute: 59, second: 59, offsetMinutes: -300 });
    expect(after).toMatchObject({ hour: 3, minute: 0, second: 0, offsetMinutes: -240 });
  });

  it('handles the date rolling over in another zone', () => {
    const p = getZonedParts(Date.parse('2026-12-31T23:30:00Z'), 'Asia/Tokyo');
    expect(p).toMatchObject({ year: 2027, month: 1, day: 1, hour: 8, minute: 30, weekday: 5 });
  });

  it('reports offsets and validates zones', () => {
    expect(formatUtcOffset(0)).toBe('UTC+00:00');
    expect(formatUtcOffset(330)).toBe('UTC+05:30');
    expect(formatUtcOffset(-300)).toBe('UTC-05:00');
    expect(formatUtcOffset(-210, 'GMT')).toBe('GMT-03:30');
    expect(isValidTimeZone('Europe/Paris')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Phobos')).toBe(false);
    expect(zoneOffsetMinutes('Europe/Paris', Date.parse('2026-01-15T12:00:00Z'))).toBe(60);
    expect(resolveTimeZone('local')).toBe(resolveTimeZone(undefined));
    expect(resolveTimeZone('Asia/Tokyo')).toBe('Asia/Tokyo');
  });

  it('never throws for an invalid zone; falls back to local time', () => {
    const now = Date.parse('2026-01-15T12:00:00Z');
    const bad = getZonedParts(now, 'Not/AZone');
    const local = getZonedParts(now, 'local');
    expect(bad).toEqual(local);
  });

  it('converts zoned wall-clock times to UTC (for alarms and DST)', () => {
    const winter = zonedTimeToUtc(2026, 1, 15, 9, 30, 0, 'America/New_York');
    expect(new Date(winter).toISOString()).toBe('2026-01-15T14:30:00.000Z');
    const summer = zonedTimeToUtc(2026, 7, 15, 9, 30, 0, 'America/New_York');
    expect(new Date(summer).toISOString()).toBe('2026-07-15T13:30:00.000Z');
    const round = getZonedParts(zonedTimeToUtc(2026, 7, 15, 9, 30, 0, 'Asia/Kolkata'), 'Asia/Kolkata');
    expect(round).toMatchObject({ hour: 9, minute: 30, second: 0 });
    const tokyo = zonedTimeToUtc(2026, 12, 31, 23, 59, 0, 'Asia/Tokyo');
    expect(new Date(tokyo).toISOString()).toBe('2026-12-31T14:59:00.000Z');
  });
});

describe('TimeService scheduler', () => {
  it('fires subscribers on real second boundaries and stops after unsubscribe', () => {
    const svc = new TimeService();
    const fired: number[] = [];
    const un = svc.subscribe((n) => fired.push(n), 1000);
    expect(fired).toHaveLength(1); // immediate first call
    const base = Math.floor(Date.now() / 1000) * 1000;
    svc.tickForTest(base + 1000);
    expect(fired).toHaveLength(2);
    svc.tickForTest(base + 1400); // same second, no new tick
    expect(fired).toHaveLength(2);
    svc.tickForTest(base + 2000);
    expect(fired).toHaveLength(3);
    un();
    expect(svc.subscriberCount).toBe(0);
    svc.tickForTest(base + 9000);
    expect(fired).toHaveLength(3);
  });

  it('supports multiple cadences and isolates failing subscribers', () => {
    const svc = new TimeService();
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fast: number[] = [];
    const slow: number[] = [];
    const u1 = svc.subscribe(() => {
      throw new Error('boom');
    }, 50);
    const u2 = svc.subscribe((n) => fast.push(n), 16);
    const u3 = svc.subscribe((n) => slow.push(n), 60000);
    expect(svc.subscriberCount).toBe(3);
    const t = Date.now() + 10;
    svc.tickForTest(t);
    svc.tickForTest(t + 700);
    expect(fast.length).toBeGreaterThanOrEqual(2);
    expect(slow.length).toBe(1); // only the immediate call; minute boundary not reached
    u1();
    u2();
    u3();
    expect(svc.subscriberCount).toBe(0);
    err.mockRestore();
  });

  it('resync wakes every subscriber', () => {
    const svc = new TimeService();
    const seen: number[] = [];
    const un = svc.subscribe((n) => seen.push(n), 60000);
    expect(seen).toHaveLength(1);
    svc.resync();
    const t = Date.now();
    svc.tickForTest(t + 1);
    expect(seen.length).toBeGreaterThanOrEqual(2);
    un();
  });
});
