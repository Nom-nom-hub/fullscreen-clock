/**
 * Accent colour: rotates every chromatic colour in the design's elements (text, glow, outlines,
 * shapes, widget tints, gradients) by the hue change of the chosen accent, so the whole design
 * follows the accent while the canvas background and layout stay untouched.
 */
import type { Design } from '../schema/types';
import { hslToRgb, parseColor, rgbToHsl } from '../clock/palette';

function hueOf(color: string): number | null {
  const c = parseColor(color);
  if (!c) return null;
  return rgbToHsl(c.r, c.g, c.b)[0];
}

function toCss(r: number, g: number, b: number, a: number): string {
  if (a >= 0.999) {
    return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
  }
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

function shiftColor(color: string, delta: number): string {
  const c = parseColor(color);
  if (!c) return color;
  const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
  if (s < 0.2 || l < 0.04 || l > 0.96) return color;
  const [r, g, b] = hslToRgb((h + delta + 360) % 360, s, l);
  return toCss(r, g, b, c.a);
}

function shiftValue(value: unknown, delta: number): unknown {
  if (typeof value === 'string') {
    return parseColor(value) ? shiftColor(value, delta) : value;
  }
  if (Array.isArray(value)) return value.map((v) => shiftValue(v, delta));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = shiftValue(v, delta);
    }
    return out;
  }
  return value;
}

/** Apply an accent change to a design. Returns the design unchanged when either colour is invalid. */
export function applyAccentChange(design: Design, fromAccent: string, toAccent: string): Design {
  const from = hueOf(fromAccent);
  const to = hueOf(toAccent);
  if (from === null || to === null) {
    return { ...design, theme: { accent: toAccent } };
  }
  let delta = (to - from) % 360;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  if (Math.abs(delta) < 0.01) {
    return { ...design, theme: { accent: toAccent } };
  }
  return {
    ...design,
    elements: design.elements.map((el) => shiftValue(el, delta) as Design['elements'][number]),
    theme: { accent: toAccent },
  };
}
