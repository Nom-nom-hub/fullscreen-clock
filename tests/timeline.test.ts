import { describe, expect, it } from 'vitest';
import { applyTimeline, clampTimelineTime, easeValue, sampleTimeline, sampleTrack } from '../src/clock/timeline';
import type { DesignElement, Timeline } from '../src/schema/types';
import { createElement } from '../src/schema/defaults';

const kf = (id: string, t: number, value: number, easing: 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' = 'linear') => ({ id, t, value, easing });

function timeline(partial: Partial<Timeline> = {}): Timeline {
  return {
    duration: 1000,
    loop: false,
    tracks: [
      { id: 't1', elementId: 'el-1', property: 'x', keyframes: [kf('a', 0, 0), kf('b', 1000, 100)] },
      { id: 't2', elementId: 'el-1', property: 'opacity', keyframes: [kf('c', 0, 0), kf('d', 1000, 1, 'ease-in')] },
      { id: 't3', elementId: 'el-2', property: 'scale', keyframes: [kf('e', 250, 1), kf('f', 750, 2)] },
    ],
    ...partial,
  };
}

describe('timeline easing and sampling', () => {
  it('eases values between 0 and 1', () => {
    expect(easeValue('linear', 0.5)).toBeCloseTo(0.5);
    expect(easeValue('ease-in', 0.5)).toBeCloseTo(0.125);
    expect(easeValue('ease-out', 0.5)).toBeCloseTo(0.875);
    expect(easeValue('ease-in-out', 0.5)).toBeCloseTo(0.5);
    expect(easeValue('linear', -3)).toBe(0);
    expect(easeValue('linear', 3)).toBe(1);
  });

  it('clamps time for non-looping timelines and wraps for looping ones', () => {
    expect(clampTimelineTime({ duration: 1000, loop: false }, -50)).toBe(0);
    expect(clampTimelineTime({ duration: 1000, loop: false }, 2500)).toBe(1000);
    expect(clampTimelineTime({ duration: 1000, loop: true }, 2500)).toBe(500);
    expect(clampTimelineTime({ duration: 1000, loop: true }, -250)).toBe(750);
  });

  it('interpolates between keyframes with the later keyframe easing', () => {
    const track = { id: 't', elementId: 'e', property: 'x' as const, keyframes: [kf('a', 0, 0), kf('b', 1000, 100, 'ease-in')] };
    expect(sampleTrack(track, 0, 1000)).toBe(0);
    expect(sampleTrack(track, 500, 1000)).toBeCloseTo(12.5);
    expect(sampleTrack(track, 1000, 1000)).toBe(100);
  });

  it('clamps to the first and last keyframe outside the keyframe range', () => {
    const track = { id: 't', elementId: 'e', property: 'y' as const, keyframes: [kf('a', 200, 10), kf('b', 400, 50)] };
    expect(sampleTrack(track, 0, 1000)).toBe(10);
    expect(sampleTrack(track, 100, 1000)).toBe(10);
    expect(sampleTrack(track, 900, 1000)).toBe(50);
  });

  it('returns null for a track with no keyframes', () => {
    expect(sampleTrack({ id: 't', elementId: 'e', property: 'x', keyframes: [] }, 100, 1000)).toBeNull();
  });

  it('samples every track grouped by element', () => {
    const tl = timeline();
    const at0 = sampleTimeline(tl, 0);
    expect(at0['el-1']).toEqual({ x: 0, opacity: 0 });
    const mid = sampleTimeline(tl, 500);
    expect(mid['el-1'].x).toBeCloseTo(50);
    expect(mid['el-1'].opacity).toBeCloseTo(0.125);
    expect(mid['el-2'].scale).toBeCloseTo(1.5);
    expect(sampleTimeline(tl, 100).scale).toBeUndefined();
  });

  it('loops by default and wraps elapsed time', () => {
    const tl = timeline({ loop: true });
    expect(sampleTimeline(tl, 1500)['el-1'].x).toBeCloseTo(50);
    expect(sampleTimeline(tl, 2500)['el-1'].x).toBeCloseTo(50);
  });

  it('handles empty or missing timelines', () => {
    expect(sampleTimeline(undefined, 100)).toEqual({});
    expect(sampleTimeline({ duration: 1000, loop: true, tracks: [] }, 100)).toEqual({});
  });
});

describe('applyTimeline', () => {
  const base: DesignElement = { ...createElement('text'), id: 'el-1', position: { x: 100, y: 200 }, rotation: 10, opacity: 0.8 };

  it('returns the same element when there is no override', () => {
    expect(applyTimeline(base, undefined)).toBe(base);
  });

  it('adds offsets, rotation and multiplies opacity', () => {
    const out = applyTimeline(base, { x: 25, y: -10, rotation: 45, opacity: 0.5 });
    expect(out.position).toEqual({ x: 125, y: 190 });
    expect(out.rotation).toBe(55);
    expect(out.opacity).toBeCloseTo(0.4);
    expect(base.position).toEqual({ x: 100, y: 200 });
    expect(base.opacity).toBe(0.8);
  });

  it('clamps resulting opacity to 0..1 and reports the scale', () => {
    const scale = { value: 1 };
    const out = applyTimeline(base, { opacity: 4 }, scale);
    expect(out.opacity).toBe(1);
    expect(scale.value).toBe(1);
    const s2 = { value: 1 };
    applyTimeline(base, { scale: 1.8 }, s2);
    expect(s2.value).toBeCloseTo(1.8);
  });

  it('does not clone when every offset is zero', () => {
    const scale = { value: 1 };
    const out = applyTimeline(base, { x: 0, scale: 2 }, scale);
    expect(out).toBe(base);
    expect(scale.value).toBe(2);
  });
});
