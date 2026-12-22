import { describe, expect, it } from 'vitest';
import { bandsFromFrequencyData, peakLevel, waveformPoints } from '../src/services/audio';

const buf = (values: number[]) => new Uint8Array(values);

describe('audio helpers', () => {
  it('returns zeros for empty data', () => {
    expect(bandsFromFrequencyData([], 8, 1, false)).toEqual(new Array(8).fill(0));
    expect(waveformPoints([], 4)).toEqual([0, 0, 0, 0]);
    expect(peakLevel([])).toBe(0);
  });

  it('averages frequency bins into the requested number of bars', () => {
    const data = buf([0, 0, 255, 255, 255, 255, 0, 0]);
    const bars = bandsFromFrequencyData(data, 4, 1, false);
    expect(bars).toHaveLength(4);
    expect(bars[0]).toBe(0);
    expect(bars[1]).toBeCloseTo(1);
    expect(bars[2]).toBeCloseTo(1);
    expect(bars[3]).toBe(0);
  });

  it('applies sensitivity and clamps to 0..1', () => {
    const data = buf([128, 128, 128, 128]);
    const low = bandsFromFrequencyData(data, 4, 0.5, false);
    const high = bandsFromFrequencyData(data, 4, 3, false);
    expect(low.every((v) => v >= 0 && v < 0.6)).toBe(true);
    expect(high.every((v) => v <= 1)).toBe(true);
    expect(high[0]).toBeGreaterThan(low[0]);
  });

  it('mirrors bars symmetrically when mirror is on', () => {
    const data = buf(Array.from({ length: 64 }, (_, i) => (i < 16 ? 255 : i < 32 ? 120 : i < 48 ? 60 : 10)));
    const bars = bandsFromFrequencyData(data, 16, 1, true);
    expect(bars).toHaveLength(16);
    for (let i = 0; i < bars.length; i++) {
      expect(bars[i]).toBeCloseTo(bars[bars.length - 1 - i]);
    }
  });

  it('respects the minimum bar count and caps the maximum', () => {
    expect(bandsFromFrequencyData(buf([255, 0, 0, 0]), 1, 1, false).length).toBe(2);
    expect(bandsFromFrequencyData(buf([10, 20, 30, 40]), 500, 1, false).length).toBe(128);
  });

  it('down-samples a waveform to -1..1 points', () => {
    // 128 is center (0), 0 is -1, 255 is +1.
    const data = buf([128, 0, 255, 128]);
    const pts = waveformPoints(data, 4);
    expect(pts).toHaveLength(4);
    expect(pts[0]).toBe(0);
    expect(pts[1]).toBeCloseTo(-1);
    expect(pts[2]).toBeGreaterThan(0.98);
    expect(pts[3]).toBeCloseTo(0);
  });

  it('measures the peak level of a time-domain buffer', () => {
    expect(peakLevel(buf([128, 128, 128]))).toBe(0);
    expect(peakLevel(buf([128, 192, 128]))).toBeCloseTo(0.5);
    expect(peakLevel(buf([128, 0, 128]))).toBeCloseTo(1);
  });
});
