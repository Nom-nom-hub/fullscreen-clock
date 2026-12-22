import { describe, expect, it } from 'vitest';
import {
  analogAngles,
  binaryTime,
  clockGroups,
  dayOfYear,
  digitalTokens,
  englishWordGrid,
  formatCountdown,
  formatDateParts,
  formatStopwatch,
  isoWeek,
  progressFraction,
  roundToFive,
  timeInWords,
  WORD_GRID_ROWS,
} from '../src/clock/format';
import { getZonedParts } from '../src/clock/time';

describe('digital clock formatting', () => {
  const parts = getZonedParts(Date.UTC(2026, 0, 2, 15, 4, 5, 42), 'UTC');

  it('formats 24h with leading zeros and milliseconds', () => {
    const t = digitalTokens(parts, '24h', { leadingZero: true });
    expect(t).toMatchObject({ hour: '15', minute: '04', second: '05', ms: '042', ampm: 'PM', use24: true });
  });

  it('formats 12h with midnight and noon handling', () => {
    expect(digitalTokens(parts, '12h').hour).toBe('03');
    expect(digitalTokens(parts, '12h').ampm).toBe('PM');
    const midnight = getZonedParts(Date.UTC(2026, 0, 2, 0, 30, 0), 'UTC');
    expect(digitalTokens(midnight, '12h')).toMatchObject({ hour: '12', ampm: 'AM' });
    const noon = getZonedParts(Date.UTC(2026, 0, 2, 12, 0, 0), 'UTC');
    expect(digitalTokens(noon, '12h')).toMatchObject({ hour: '12', ampm: 'PM' });
  });

  it('can omit leading zeros', () => {
    const morning = getZonedParts(Date.UTC(2026, 0, 2, 9, 5, 7), 'UTC');
    expect(digitalTokens(morning, '12h', { leadingZero: false })).toMatchObject({ hour: '9', minute: '05', second: '07' });
  });

  it('builds flip-clock groups', () => {
    const t = digitalTokens(parts, '24h');
    expect(clockGroups(t, true)).toEqual(['15', '04', '05']);
    expect(clockGroups(t, false)).toEqual(['15', '04']);
  });
});

describe('analog clock math', () => {
  it('computes hand angles for stepped seconds', () => {
    const p = getZonedParts(Date.UTC(2026, 0, 2, 3, 30, 0), 'UTC');
    const a = analogAngles(p);
    expect(a.hour).toBeCloseTo(105, 5);
    expect(a.minute).toBeCloseTo(180, 5);
    expect(a.second).toBeCloseTo(0, 5);
  });

  it('supports smooth seconds (millisecond interpolation) without drift', () => {
    const p = getZonedParts(Date.UTC(2026, 0, 2, 3, 30, 0, 500), 'UTC');
    expect(analogAngles(p).second).toBeCloseTo(0, 5); // stepped hand sits on the second
    expect(analogAngles(p, { smooth: true }).second).toBeCloseTo(3, 5);
    expect(analogAngles(p, { smooth: true }).minute).toBeCloseTo(180.05, 4);
    expect(analogAngles(p, { smooth: true }).hour).toBeCloseTo(105.004166, 3);
  });

  it('supports counter-clockwise rotation', () => {
    const p = getZonedParts(Date.UTC(2026, 0, 2, 3, 15, 0), 'UTC');
    const cw = analogAngles(p);
    const ccw = analogAngles(p, { direction: 'ccw' });
    expect(ccw.hour).toBeCloseTo(-cw.hour, 6);
    expect(ccw.minute).toBeCloseTo(-cw.minute, 6);
  });
});

describe('durations', () => {
  it('formats the stopwatch', () => {
    expect(formatStopwatch(0)).toBe('00:00.00');
    expect(formatStopwatch(61234)).toBe('01:01.23');
    expect(formatStopwatch(61234, false)).toBe('01:01');
    expect(formatStopwatch(3600000 + 5)).toBe('60:00.00');
    expect(formatStopwatch(-50)).toBe('00:00.00');
  });

  it('formats countdowns rounded up to the next second', () => {
    expect(formatCountdown(90061000, { showDays: true }).text).toBe('1d 01:01:01');
    expect(formatCountdown(1500).text).toBe('0:02');
    expect(formatCountdown(0).text).toBe('0:00');
    const withHours = formatCountdown(3 * 3600000 + 61000, { showHours: true }).text;
    expect(withHours).toBe('3:01:01');
  });
});

describe('dates', () => {
  it('computes day of year including leap years', () => {
    expect(dayOfYear({ year: 2026, month: 1, day: 1 })).toBe(1);
    expect(dayOfYear({ year: 2026, month: 12, day: 31 })).toBe(365);
    expect(dayOfYear({ year: 2024, month: 12, day: 31 })).toBe(366);
    expect(dayOfYear({ year: 2024, month: 3, day: 1 })).toBe(61);
  });

  it('computes ISO week numbers across year boundaries', () => {
    expect(isoWeek({ year: 2026, month: 1, day: 1 })).toEqual({ week: 1, year: 2026 });
    expect(isoWeek({ year: 2025, month: 12, day: 29 })).toEqual({ week: 1, year: 2026 });
    expect(isoWeek({ year: 2026, month: 12, day: 31 })).toEqual({ week: 53, year: 2026 });
    expect(isoWeek({ year: 2026, month: 12, day: 22 })).toEqual({ week: 52, year: 2026 });
  });

  it('formats localized date parts in a fixed zone', () => {
    const p = getZonedParts(Date.UTC(2026, 0, 2, 15, 4, 5), 'UTC');
    expect(formatDateParts(p, 'year', 'long', 'en-US')).toBe('2026');
    expect(formatDateParts(p, 'weekday', 'long', 'en-US')).toBe('Friday');
    expect(formatDateParts(p, 'weekday', 'short', 'en-US')).toBe('Fri');
    expect(formatDateParts(p, 'month', 'long', 'en-US')).toBe('January');
    expect(formatDateParts(p, 'month', 'long', 'de-DE')).toBe('Januar');
    expect(formatDateParts(p, 'day-of-year', 'long')).toBe('Day 2');
    expect(formatDateParts(p, 'week-number', 'long')).toBe('Week 01');
    expect(formatDateParts(p, 'full', 'long', 'en-US')).toBe('Friday, January 2, 2026');
    expect(formatDateParts(p, 'full', 'numeric', 'en-US')).toBe('01/02/2026');
    expect(formatDateParts(p, 'short', 'short', 'en-US')).toBe('Jan 2');
  });
});

describe('progress metrics', () => {
  const at = (y: number, m: number, d: number, h = 0, mi = 0, s = 0, ms = 0) => getZonedParts(Date.UTC(y, m - 1, d, h, mi, s, ms), 'UTC');

  it('measures day progress', () => {
    const p = progressFraction(at(2026, 1, 2, 12, 0, 0), 'day', Date.UTC(2026, 0, 2, 12));
    expect(p.fraction).toBeCloseTo(0.5, 6);
    expect(p.label).toBe('50%');
    expect(progressFraction(at(2026, 1, 2, 0, 0, 0), 'day', 0).fraction).toBe(0);
  });

  it('measures week progress starting Monday', () => {
    // 2026-01-05 is a Monday
    expect(progressFraction(at(2026, 1, 5, 0, 0, 0), 'week', 0).fraction).toBeCloseTo(0, 6);
    // 2026-01-11 is a Sunday
    expect(progressFraction(at(2026, 1, 11, 12, 0, 0), 'week', 0).fraction).toBeCloseTo(6.5 / 7, 6);
  });

  it('measures month progress with variable month length', () => {
    expect(progressFraction(at(2026, 2, 15, 12, 0, 0), 'month', 0).fraction).toBeCloseTo(14.5 / 28, 6);
    expect(progressFraction(at(2026, 1, 16, 12, 0, 0), 'month', 0).fraction).toBeCloseTo(15.5 / 31, 6);
  });

  it('measures year progress', () => {
    expect(progressFraction(at(2026, 7, 2, 12, 0, 0), 'year', 0).fraction).toBeCloseTo((183 - 1 + 0.5) / 365, 6);
    expect(progressFraction(at(2024, 12, 31, 18, 0, 0), 'year', 0).fraction).toBeCloseTo((366 - 1 + 0.75) / 366, 6);
  });

  it('handles countdown targets, including past targets', () => {
    const now = Date.UTC(2026, 0, 2, 12, 0, 0);
    const target = new Date(now + 12 * 3600000).toISOString();
    const p = progressFraction(at(2026, 1, 2, 12), 'countdown', now, target);
    expect(p.fraction).toBeCloseTo(0.5, 6);
    expect(p.label).toBe('720:00');
    expect(progressFraction(at(2026, 1, 2, 12), 'countdown', now, new Date(now - 5000).toISOString()).fraction).toBe(0);
    expect(progressFraction(at(2026, 1, 2, 12), 'countdown', now, 'not-a-date').fraction).toBe(0);
  });
});

describe('binary clock', () => {
  it('encodes BCD columns for hours, minutes and seconds', () => {
    const p = getZonedParts(Date.UTC(2026, 0, 2, 15, 4, 5), 'UTC');
    const cols = binaryTime(p, true);
    expect(cols).toHaveLength(6);
    expect(cols.map((c) => c.bits)).toEqual([
      [false, true], // 1
      [false, true, false, true], // 5
      [false, false, false], // 0
      [false, true, false, false], // 4
      [false, false, false], // 0
      [false, true, false, true], // 5
    ]);
    expect(cols.map((c) => c.label)).toEqual(['H', 'H', 'M', 'M', 'S', 'S']);
  });

  it('omits seconds when disabled and supports row representations', () => {
    const p = getZonedParts(Date.UTC(2026, 0, 2, 15, 4, 5), 'UTC');
    expect(binaryTime(p, false)).toHaveLength(4);
    const rows = binaryTime(p, true, 'binary-6');
    expect(rows).toHaveLength(3);
    expect(rows[0].bits).toEqual([false, false, true, true, true, true]); // 15 in 6 bits
    expect(rows[2].bits).toEqual([false, false, false, true, false, true]); // 5 in 6 bits
    const five = binaryTime(p, false, 'binary-4'); // 5-bit rows
    expect(five.map((r) => r.label)).toEqual(['H', 'M']);
    expect(five[0].bits).toEqual([false, true, true, true, true]); // 15 in 5 bits
  });
});

describe('word clock', () => {
  it('rounds to the nearest five minutes, rolling the hour', () => {
    expect(roundToFive(10, 8)).toMatchObject({ hour24: 10, hourIndex: 10, step: 2 });
    expect(roundToFive(10, 58)).toMatchObject({ hour24: 11, hourIndex: 11, step: 0 });
    expect(roundToFive(23, 58)).toMatchObject({ hour24: 0, hourIndex: 12, step: 0 });
    expect(roundToFive(0, 30)).toMatchObject({ hourIndex: 12, step: 6 });
  });

  it('writes English time in words', () => {
    expect(timeInWords('en', 10, 8).text).toBe('It is ten past ten');
    expect(timeInWords('en', 10, 0).text).toBe('It is ten o’clock');
    expect(timeInWords('en', 10, 30).text).toBe('It is half past ten');
    expect(timeInWords('en', 10, 45).text).toBe('It is quarter to eleven');
    expect(timeInWords('en', 10, 25).text).toBe('It is twenty five past ten');
    expect(timeInWords('en', 10, 25).activeWords).toContain('twenty');
    expect(timeInWords('en', 10, 25).activeWords).toContain('five');
    expect(timeInWords('en', 0, 0).text).toBe('It is twelve o’clock');
  });

  it('writes other languages', () => {
    expect(timeInWords('de', 10, 8).text).toBe('Es ist zehn nach zehn');
    expect(timeInWords('de', 10, 30).text).toBe('Es ist halb elf');
    expect(timeInWords('de', 10, 0).text).toBe('Es ist zehn Uhr');
    expect(timeInWords('es', 10, 30).text).toBe('Son las diez y media');
    expect(timeInWords('es', 1, 15).text).toBe('Es la una y cuarto');
    expect(timeInWords('fr', 10, 0).text).toBe('Il est dix heures');
    expect(timeInWords('fr', 10, 30).text).toBe('Il est dix heures et demie');
    expect(timeInWords('it', 10, 45).text).toBe('Sono le undici meno quarto');
    expect(timeInWords('pt', 10, 15).text).toBe('São dez e um quarto');
    expect(timeInWords('en', 15, 0).text).toBe('It is three o’clock');
  });

  it('has a well-formed English letter grid', () => {
    expect(WORD_GRID_ROWS).toHaveLength(10);
    WORD_GRID_ROWS.forEach((r) => expect(r).toHaveLength(11));
  });

  it('highlights the right letters in the English grid', () => {
    const { active, period } = englishWordGrid(10, 8);
    expect(period).toBe('AM');
    expect(active.has('0-0')).toBe(true); // IT
    expect(active.has('0-4')).toBe(true); // IS
    expect(active.has('4-0')).toBe(true); // PAST
    expect(active.has('9-0')).toBe(true); // hour TEN
    expect(active.has('3-5')).toBe(true); // minute TEN
    expect(active.has('6-0')).toBe(false); // FOUR must not light up
    const pm = englishWordGrid(22, 45);
    expect(pm.period).toBe('PM');
    expect(pm.active.has('0-9')).toBe(true);
    expect(pm.active.has('0-7')).toBe(false);
    expect(pm.active.has('1-2')).toBe(true); // QUARTER
    expect(pm.active.has('3-9')).toBe(true); // TO
    expect(pm.active.has('7-5')).toBe(true); // hour ELEVEN
    const hourFive = englishWordGrid(5, 0);
    expect(hourFive.active.has('6-4')).toBe(true); // hour FIVE on row 6
    expect(hourFive.active.has('2-6')).toBe(false); // minute FIVE must not light up
  });
});
