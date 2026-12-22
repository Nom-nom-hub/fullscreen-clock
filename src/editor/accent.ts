/**
 * Accent colour: rotates every chromatic colour in the design's elements (text, glow, outlines,
 * shapes, widget tints, gradients) by the hue change of the chosen accent, so the whole design
 * follows the accent while the canvas background and layout stay untouched.
 */
import type { Design, DesignElement } from '../schema/types';
import { hslToRgb, parseColor, rgbToHsl, type RGBA } from '../clock/palette';

const HSL_RE = /^hsla?\(\s*([+-]?(?:\d+\.?\d*|\.\d+))(?:deg)?\s*[,\s]\s*([\d.]+)%\s*[,\s]\s*([\d.]+)%(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i;

/** Parse every colour format the design validator accepts (hex, rgb/rgba, hsl/hsla). */
function parseAccentColor(input: string): RGBA | null {
  const rgb = parseColor(input);
  if (rgb) return rgb;
  const m = HSL_RE.exec(input.trim());
  if (!m) return null;
  const h = ((parseFloat(m[1]) % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, parseFloat(m[2]))) / 100;
  const l = Math.max(0, Math.min(100, parseFloat(m[3]))) / 100;
  let a = 1;
  if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  a = Math.max(0, Math.min(1, Number.isFinite(a) ? a : 1));
  const [r, g, b] = hslToRgb(h, s, l);
  return { r, g, b, a };
}

function hueOf(color: string): number | null {
  const c = parseAccentColor(color);
  if (!c) return null;
  return rgbToHsl(c.r, c.g, c.b)[0];
}

function toCss(r: number, g: number, b: number, a: number): string {
  if (a >= 0.999) {
    return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
  }
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${Number(a.toFixed(3))})`;
}

function shiftColor(color: string, delta: number): string {
  const c = parseAccentColor(color);
  if (!c) return color;
  const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
  // Only pure greys (zero saturation) count as neutral. Muted tints keep their own hue shift.
  if (s < 0.01) return color;
  const [r, g, b] = hslToRgb((h + delta + 360) % 360, s, l);
  return toCss(r, g, b, c.a);
}

/** Only rewrite colour-valued properties, never user-authored text or names that look like colours. */
function isColorKey(key: string): boolean {
  return /colou?r\d*$/i.test(key) || key === 'fill' || key === 'stroke';
}

function shiftValue(value: unknown, delta: number, key?: string): unknown {
  if (typeof value === 'string') {
    return key && isColorKey(key) ? shiftColor(value, delta) : value;
  }
  if (Array.isArray(value)) return value.map((v) => shiftValue(v, delta, key));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = shiftValue(v, delta, k);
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
  const variants = design.variants?.map((v) => ({
    ...v,
    elements: v.elements.map((el) => shiftValue(el, delta) as DesignElement),
    ...(v.accent ? { accent: shiftColor(v.accent, delta) } : {}),
  }));
  return {
    ...design,
    elements: design.elements.map((el) => shiftValue(el, delta) as DesignElement),
    ...(variants ? { variants } : {}),
    theme: { accent: toAccent },
  };
}
