import type { DesignElement, Timeline, TimelineEasing, TimelineProperty, TimelineTrack } from '../schema/types';

export interface TimelineOverride {
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
}

/* ---------- Timeline helpers shared by the renderer and the editor ---------- */

export function timelineTrackKey(elementId: string, property: TimelineProperty): string {
  return `${elementId}:${property}`;
}

export function defaultTimelineValue(property: TimelineProperty): number {
  return property === 'scale' || property === 'opacity' ? 1 : 0;
}

export function clampTimelineTime(timeline: Pick<Timeline, 'duration' | 'loop'>, elapsedMs: number): number {
  const duration = Math.max(1, timeline.duration);
  const t = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  if (timeline.loop) return ((t % duration) + duration) % duration;
  return Math.min(duration, Math.max(0, t));
}

export function easeValue(easing: TimelineEasing, u: number): number {
  const x = Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0));
  switch (easing) {
    case 'linear':
      return x;
    case 'ease':
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case 'ease-in':
      return x * x * x;
    case 'ease-out':
      return 1 - Math.pow(1 - x, 3);
    case 'ease-in-out':
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    default:
      return x;
  }
}

/** Value of one track at a time in ms. Keyframes must be sorted by t. */
export function sampleTrack(track: TimelineTrack, timeMs: number, duration: number): number | null {
  const kfs = track.keyframes;
  if (!Array.isArray(kfs) || kfs.length === 0) return null;
  const sorted = [...kfs].sort((a, b) => a.t - b.t);
  const t = Math.min(Math.max(0, duration), Math.max(0, timeMs));
  if (t <= sorted[0].t) return sorted[0].value;
  const last = sorted[sorted.length - 1];
  if (t >= last.t) return last.value;
  for (let i = 1; i < sorted.length; i++) {
    const b = sorted[i];
    if (t <= b.t) {
      const a = sorted[i - 1];
      const span = b.t - a.t;
      if (span <= 0) return b.value;
      const u = easeValue(b.easing ?? 'ease-in-out', (t - a.t) / span);
      return a.value + (b.value - a.value) * u;
    }
  }
  return last.value;
}

/**
 * Sample every track of a timeline at elapsedMs (ms since the timeline started).
 * Returns overrides keyed by element id: x/y are offsets (px), scale a multiplier,
 * rotation an offset (degrees) and opacity a multiplier of the element opacity.
 */
export function sampleTimeline(timeline: Timeline | null | undefined, elapsedMs: number): Record<string, TimelineOverride> {
  const out: Record<string, TimelineOverride> = {};
  if (!timeline || !Array.isArray(timeline.tracks) || timeline.tracks.length === 0) return out;
  const duration = Math.max(1, timeline.duration || 1);
  const local = clampTimelineTime({ duration, loop: timeline.loop }, elapsedMs);
  for (const track of timeline.tracks) {
    if (!track || !track.elementId) continue;
    const value = sampleTrack(track, local, duration);
    if (value === null) continue;
    const target = out[track.elementId] ?? (out[track.elementId] = {});
    switch (track.property) {
      case 'x':
        target.x = value;
        break;
      case 'y':
        target.y = value;
        break;
      case 'scale':
        target.scale = Math.max(0, value);
        break;
      case 'rotation':
        target.rotation = value;
        break;
      case 'opacity':
        target.opacity = Math.min(1, Math.max(0, value));
        break;
    }
  }
  return out;
}

/** Apply an override to an element. Returns a new element; the source is never changed. */
export function applyTimeline(el: DesignElement, o: TimelineOverride | undefined, scaleOut?: { value: number }): DesignElement {
  if (!o) {
    if (scaleOut) scaleOut.value = 1;
    return el;
  }
  const opacity = o.opacity === undefined ? el.opacity : Math.min(1, Math.max(0, el.opacity * o.opacity));
  if (scaleOut) scaleOut.value = o.scale === undefined ? 1 : Math.max(0, o.scale);
  if (
    (o.x === undefined || o.x === 0) &&
    (o.y === undefined || o.y === 0) &&
    (o.rotation === undefined || o.rotation === 0) &&
    opacity === el.opacity
  ) {
    return el;
  }
  return {
    ...el,
    position: { x: el.position.x + (o.x ?? 0), y: el.position.y + (o.y ?? 0) },
    rotation: el.rotation + (o.rotation ?? 0),
    opacity,
  };
}
