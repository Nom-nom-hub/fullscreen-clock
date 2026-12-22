import { describe, expect, it } from 'vitest';
import { validateDesign } from '../src/schema/validate';
import { createDesign, createElement, defaultBackground } from '../src/schema/defaults';
import { variantDurationMs } from '../src/clock/variants';
import { sampleTimeline, applyTimeline } from '../src/clock/timeline';
import { DEFAULT_BASE_VARIANT_MS } from '../src/clock/variants';

function baseDesign() {
  return createDesign('Creative round trip', {
    canvas: { width: 1920, height: 1080, background: defaultBackground({ type: 'shader' }) },
  });
}

describe('creative schema round trip', () => {
  it('keeps a timeline with two tracks and their keyframes', () => {
    const d = baseDesign();
    const clock = createElement('digital-clock');
    d.elements = [clock];
    d.timeline = {
      duration: 8000,
      loop: true,
      tracks: [
        { id: 'trk-x', elementId: clock.id, property: 'x', keyframes: [{ id: 'kf-1', t: 0, value: 0, easing: 'ease-in-out' }, { id: 'kf-2', t: 8000, value: 400, easing: 'linear' }] },
        { id: 'trk-r', elementId: clock.id, property: 'rotation', keyframes: [{ id: 'kf-3', t: 0, value: 0, easing: 'ease-in-out' }, { id: 'kf-4', t: 8000, value: 30, easing: 'ease-out' }] },
      ],
    };
    const res = validateDesign(JSON.parse(JSON.stringify(d)));
    expect(res.ok).toBe(true);
    const out = res.design!;
    expect(out.timeline?.tracks).toHaveLength(2);
    expect(out.timeline?.tracks[0].keyframes.map((k) => k.value)).toEqual([0, 400]);
    expect(out.timeline?.tracks[1].property).toBe('rotation');
    // The validated timeline drives a real movement at the midpoint.
    const mid = sampleTimeline(out.timeline!, 4000)[clock.id];
    expect(mid.x).toBeGreaterThan(0);
    expect(mid.x).toBeLessThan(400);
    const moved = applyTimeline(out.elements[0], mid);
    expect(moved.position.x).toBeGreaterThan(out.elements[0].position.x);
    expect(moved.rotation).toBeGreaterThan(0);
  });

  it('sanitizes keyframe times, values and unknown properties', () => {
    const d = baseDesign();
    const clock = createElement('digital-clock');
    d.elements = [clock];
    const raw = {
      ...d,
      timeline: {
        duration: 5000,
        loop: 'yes',
        tracks: [
          { id: 't1', elementId: clock.id, property: 'scale', keyframes: [{ t: 9000, value: 500, easing: 'bogus' }, { t: -5, value: -3 }] },
          { id: 't2', elementId: clock.id, property: 'bogus', keyframes: [{ t: 0, value: 1 }] },
          { id: 't3', elementId: 'missing-el', property: 'opacity', keyframes: [{ t: 0, value: 0.2 }] },
        ],
      },
    };
    const out = validateDesign(raw).design!;
    // A track for a missing element is kept (it may be re-linked later); an unknown property falls back to opacity.
    expect(out.timeline?.tracks).toHaveLength(3);
    expect(out.timeline!.tracks.find((t) => t.id === 't2')?.property).toBe('opacity');
    const scale = out.timeline!.tracks.find((t) => t.property === 'scale')!;
    // Keyframes are sorted by time; out-of-range values are clamped to the property limits.
    expect(scale.keyframes.map((k) => k.t)).toEqual([0, 5000]);
    expect(scale.keyframes.map((k) => k.value)).toEqual([0, 10]);
    expect(scale.keyframes[1].easing).toBe('ease-in-out');
  });

  it('keeps variants, baseDurationSec and clamps out-of-range durations', () => {
    const d = baseDesign();
    d.elements = [createElement('text', { text: 'base' })];
    d.variantMode = 'rotate';
    d.baseDurationSec = 4;
    d.transition = { type: 'glitch', duration: 900, easing: 'ease-in-out' };
    d.variants = [
      { id: 'var-1', name: 'First', elements: [createElement('text', { text: 'v1' })], durationSec: 5 },
      { id: 'var-2', name: 'Second', elements: [createElement('text', { text: 'v2' })], durationSec: 1 },
    ];
    const out = validateDesign(JSON.parse(JSON.stringify(d))).design!;
    expect(out.variantMode).toBe('rotate');
    expect(out.baseDurationSec).toBe(4);
    expect(out.variants?.map((v) => v.durationSec)).toEqual([5, 3]);
    expect(variantDurationMs(out, 0)).toBe(4000);
    expect(variantDurationMs(out, 1)).toBe(5000);
    expect(variantDurationMs(out, 2)).toBe(3000);
    expect(variantDurationMs({ ...out, baseDurationSec: undefined }, 0)).toBe(DEFAULT_BASE_VARIANT_MS);
  });

  it('drops an unsafe custom shader during validation and keeps a valid one', () => {
    const d = baseDesign();
    d.canvas.background.shader = { ...d.canvas.background.shader, preset: 'custom', glsl: 'void main() { for (int i = 0; i < 4; i++) { } gl_FragColor = vec4(1.0); }' };
    const bad = validateDesign(JSON.parse(JSON.stringify(d))).design!;
    expect(bad.canvas.background.shader.preset).toBe('custom');
    expect(bad.canvas.background.shader.glsl).toBeUndefined();

    d.canvas.background.shader.glsl = 'void main() { vec2 p = gl_FragCoord.xy / u_resolution; gl_FragColor = vec4(p, 0.5, 1.0) * u_intensity; }';
    const good = validateDesign(JSON.parse(JSON.stringify(d))).design!;
    expect(good.canvas.background.shader.glsl).toContain('gl_FragColor');
  });

  it('keeps every effect preset and falls back to none for unknown values', () => {
    for (const preset of ['none', 'chromatic', 'glitch', 'vhs', 'bloom', 'pixel']) {
      const d = baseDesign();
      const el = createElement('text', { text: 'FX' });
      el.style.effects = { preset: preset as 'chromatic', intensity: 0.4 };
      d.elements = [el];
      const out = validateDesign(JSON.parse(JSON.stringify(d))).design!;
      expect(out.elements[0].style.effects).toEqual({ preset, intensity: 0.4 });
    }
    const d = baseDesign();
    const el = createElement('text', { text: 'FX' });
    (el.style.effects as { preset: string }).preset = 'sparkle-hack';
    el.style.effects.intensity = 9;
    d.elements = [el];
    const out = validateDesign(JSON.parse(JSON.stringify(d))).design!;
    expect(out.elements[0].style.effects).toEqual({ preset: 'none', intensity: 1 });
  });

  it('keeps the audio visualizer, svg and component element settings valid after a round trip', () => {
    const d = baseDesign();
    const audio = createElement('audio-viz', { mode: 'ring', source: 'mic', bars: 999, sensitivity: 99 });
    const svg = createElement('svg');
    svg.config.svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><circle cx="5" cy="5" r="4" onclick="alert(1)"/></svg>';
    const comp = createElement('component', { componentId: 'cmp-test-lockup', label: 'Lockup' });
    d.elements = [audio, svg, comp];
    const out = validateDesign(JSON.parse(JSON.stringify(d))).design!;
    expect(out.elements[0].config).toMatchObject({ mode: 'ring', source: 'mic', bars: 96, sensitivity: 3 });
    expect(out.elements[1].config.svg).toContain('<circle');
    expect(String(out.elements[1].config.svg)).not.toMatch(/script|onclick/i);
    expect(out.elements[2].config).toMatchObject({ componentId: 'cmp-test-lockup' });
  });
});
