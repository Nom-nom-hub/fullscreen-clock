import { describe, expect, it } from 'vitest';
import { summarizeFrames } from '../src/services/perf';

describe('performance frame summary', () => {
  it('handles an empty or invalid sample list', () => {
    expect(summarizeFrames([])).toEqual({ fps: 0, avgFrameMs: 0, worstFrameMs: 0, longFrames: 0 });
    expect(summarizeFrames([0, -5, Number.NaN])).toEqual({ fps: 0, avgFrameMs: 0, worstFrameMs: 0, longFrames: 0 });
  });

  it('computes fps from the average frame time', () => {
    const s = summarizeFrames([16, 16, 16, 16]);
    expect(s.fps).toBeCloseTo(62.5, 1);
    expect(s.avgFrameMs).toBeCloseTo(16, 5);
    expect(s.worstFrameMs).toBeCloseTo(16, 5);
    expect(s.longFrames).toBe(0);
  });

  it('counts frames slower than 34 ms and reports the worst frame', () => {
    const s = summarizeFrames([10, 20, 40, 50, 100]);
    expect(s.worstFrameMs).toBe(100);
    expect(s.longFrames).toBe(3);
    expect(s.avgFrameMs).toBe(44);
    expect(s.fps).toBeCloseTo(22.7, 1);
  });

  it('rounds to one decimal place', () => {
    const s = summarizeFrames([15, 16, 17]);
    expect(s.avgFrameMs).toBe(16);
    expect(Number.isInteger(s.fps * 10)).toBe(true);
    expect(Number.isInteger(s.worstFrameMs * 10)).toBe(true);
  });
});
