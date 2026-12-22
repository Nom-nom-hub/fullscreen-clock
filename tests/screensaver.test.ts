import { describe, expect, it } from 'vitest';
import { bouncePosition, isScreensaverDue } from '../src/services/screensaver';

describe('screensaver due rule', () => {
  it('is never due when disabled', () => {
    expect(isScreensaverDue(0, 24 * 60 * 60 * 1000, 10, false)).toBe(false);
  });

  it('is due after the idle time', () => {
    expect(isScreensaverDue(1000, 1000 + 10 * 60_000 - 1, 10, true)).toBe(false);
    expect(isScreensaverDue(1000, 1000 + 10 * 60_000, 10, true)).toBe(true);
    expect(isScreensaverDue(1000, 1000 + 11 * 60_000, 10, true)).toBe(true);
  });

  it('handles invalid values', () => {
    expect(isScreensaverDue(Number.NaN, 5000, 10, true)).toBe(false);
    expect(isScreensaverDue(0, 60_000, Number.NaN, true)).toBe(false);
    expect(isScreensaverDue(0, 0.5 * 60_000, 0, true)).toBe(true);
  });
});

describe('screensaver bounce', () => {
  const areaW = 1600;
  const areaH = 900;
  const boxW = 700;
  const boxH = 394;

  it('starts at the top-left corner', () => {
    expect(bouncePosition(0, areaW, areaH, boxW, boxH)).toEqual({ x: 0, y: 0 });
  });

  it('stays inside the area for a long time', () => {
    for (let ms = 0; ms <= 600_000; ms += 1370) {
      const p = bouncePosition(ms, areaW, areaH, boxW, boxH);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(areaW - boxW);
      expect(p.y).toBeLessThanOrEqual(areaH - boxH);
    }
  });

  it('is deterministic and moves over time', () => {
    const a = bouncePosition(5000, areaW, areaH, boxW, boxH);
    const b = bouncePosition(5000, areaW, areaH, boxW, boxH);
    const c = bouncePosition(9000, areaW, areaH, boxW, boxH);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('reverses at the edges instead of jumping', () => {
    // Horizontal speed is 40 px/s; max X is 900 px, so the first edge is at 22.5 s.
    const before = bouncePosition(22_400, areaW, areaH, boxW, boxH);
    const at = bouncePosition(22_500, areaW, areaH, boxW, boxH);
    const after = bouncePosition(22_700, areaW, areaH, boxW, boxH);
    expect(at.x).toBeCloseTo(900, 5);
    expect(before.x).toBeLessThan(900);
    expect(after.x).toBeLessThan(before.x);
  });

  it('returns the origin for boxes larger than the area and for invalid numbers', () => {
    expect(bouncePosition(1000, 300, 200, 400, 300)).toEqual({ x: 0, y: 0 });
    expect(bouncePosition(Number.NaN, areaW, areaH, boxW, boxH)).toEqual({ x: 0, y: 0 });
  });
});
