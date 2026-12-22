import { describe, expect, it } from 'vitest';
import { monthGrid, moonPhase, sunTimesUTC } from '../src/clock/ambient';

const approx = (actual: number, expected: number, tolerance: number) => expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);

describe('moonPhase', () => {
  it('is a new moon at the known epoch', () => {
    const m = moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14, 0)));
    expect(m.phase).toBeLessThan(0.001);
    approx(m.illumination, 0, 0.001);
    expect(m.name).toBe('New Moon');
    expect(m.waxing).toBe(true);
  });

  it('is a full moon half a synodic month later', () => {
    const fullMs = Date.UTC(2000, 0, 6, 18, 14, 0) + (29.530588853 / 2) * 86_400_000 + 60_000;
    const m = moonPhase(new Date(fullMs));
    approx(m.phase, 0.5, 0.002);
    expect(m.phase).toBeGreaterThan(0.5);
    approx(m.illumination, 1, 0.002);
    expect(m.name).toBe('Full Moon');
    expect(m.waxing).toBe(false);
  });

  it('reports first quarter around a quarter of the cycle', () => {
    const ms = Date.UTC(2000, 0, 6, 18, 14, 0) + (29.530588853 / 4) * 86_400_000;
    const m = moonPhase(new Date(ms));
    approx(m.phase, 0.25, 0.002);
    approx(m.illumination, 0.5, 0.005);
    expect(m.name).toBe('First Quarter');
  });

  it('wraps before the epoch', () => {
    const m = moonPhase(new Date(Date.UTC(2000, 0, 6, 6, 14, 0)));
    expect(m.phase).toBeGreaterThan(0.9);
    expect(m.phase).toBeLessThan(1);
    expect(m.waxing).toBe(false);
  });
});

describe('sunTimesUTC', () => {
  it('finds a sunrise before a sunset and a daytime length in London at the equinox', () => {
    const info = sunTimesUTC(new Date(Date.UTC(2026, 2, 20, 12, 0, 0)), 51.5, -0.13);
    expect(info.sunriseMin).not.toBeNull();
    expect(info.sunsetMin).not.toBeNull();
    approx(info.daylightMin, 720, 30);
    // Around noon UTC the sun is up in London.
    expect(info.up).toBe(true);
    expect(info.altitudeDeg).toBeGreaterThan(20);
    expect(info.progress).toBeGreaterThan(0.3);
    expect(info.progress).toBeLessThan(0.7);
  });

  it('has a longer day at the summer solstice than at the winter solstice', () => {
    const summer = sunTimesUTC(new Date(Date.UTC(2026, 5, 21, 12, 0, 0)), 51.5, -0.13);
    const winter = sunTimesUTC(new Date(Date.UTC(2026, 11, 21, 12, 0, 0)), 51.5, -0.13);
    expect(summer.daylightMin).toBeGreaterThan(winter.daylightMin + 300);
  });

  it('reports polar night and polar day', () => {
    const night = sunTimesUTC(new Date(Date.UTC(2026, 11, 21, 12, 0, 0)), 80, 0);
    expect(night.sunriseMin).toBeNull();
    expect(night.sunsetMin).toBeNull();
    expect(night.up).toBe(false);
    expect(night.daylightMin).toBe(0);
    expect(night.progress).toBe(0);
    const day = sunTimesUTC(new Date(Date.UTC(2026, 5, 21, 0, 0, 0)), 80, 0);
    expect(day.sunriseMin).toBeNull();
    expect(day.sunsetMin).toBeNull();
    expect(day.up).toBe(true);
    expect(day.daylightMin).toBe(1440);
  });

  it('gives altitude below the horizon at local midnight', () => {
    const info = sunTimesUTC(new Date(Date.UTC(2026, 5, 21, 0, 30, 0)), 51.5, -0.13);
    expect(info.up).toBe(false);
    expect(info.altitudeDeg).toBeLessThan(0);
    expect(info.progress).toBe(0);
  });
});

describe('monthGrid', () => {
  it('returns 42 cells (6 weeks) for every month', () => {
    for (let m = 0; m < 12; m++) {
      const cells = monthGrid(2026, m);
      expect(cells).toHaveLength(42);
    }
  });

  it('places the first day of the month in the right column (week starts Sunday)', () => {
    // 1 March 2026 is a Sunday.
    const march = monthGrid(2026, 2, 0);
    expect(march[0]).toEqual({ day: 1, inMonth: true });
    // 1 January 2026 is a Thursday: 4 leading days from December 2025 (31, 30, 29, 28).
    const jan = monthGrid(2026, 0, 0);
    expect(jan.slice(0, 5)).toEqual([
      { day: 28, inMonth: false },
      { day: 29, inMonth: false },
      { day: 30, inMonth: false },
      { day: 31, inMonth: false },
      { day: 1, inMonth: true },
    ]);
  });

  it('supports weeks that start on Monday', () => {
    // 1 January 2026 (Thursday) is column 3 when the week starts on Monday.
    const jan = monthGrid(2026, 0, 1);
    expect(jan[0]).toEqual({ day: 29, inMonth: false });
    expect(jan[3]).toEqual({ day: 1, inMonth: true });
  });

  it('marks every day of the month exactly once and fills the rest with adjacent months', () => {
    const cells = monthGrid(2026, 1); // February 2026: 28 days, starts on Sunday
    const days = cells.filter((c) => c.inMonth).map((c) => c.day);
    expect(days).toEqual(Array.from({ length: 28 }, (_, i) => i + 1));
    const first = cells.findIndex((c) => c.inMonth);
    expect(first).toBe(0);
    expect(cells.filter((c) => !c.inMonth).every((c) => c.day >= 1 && c.day <= 31)).toBe(true);
    // Cells after the month belong to March.
    expect(cells[28]).toEqual({ day: 1, inMonth: false });
  });

  it('handles leap years', () => {
    const feb = monthGrid(2028, 1, 0);
    expect(feb.filter((c) => c.inMonth)).toHaveLength(29);
    const inMonth = feb.filter((c) => c.inMonth);
    expect(inMonth[inMonth.length - 1].day).toBe(29);
  });
});
