/**
 * Clock light/dark appearance.
 *
 * Every design is authored in one tone: a dark design (dark background, light ink) or a light design
 * (light background, dark ink). To show a design in the other tone, the engine inverts the lightness of
 * every colour and keeps hue and saturation. That turns a dark night clock into a light daytime clock,
 * and a light paper design into a dark one, with the same layout and accents.
 *
 * Image and video sources are never touched. Vignette is softened in light tone so corners stay clean.
 */
import type { Design, Settings } from '../schema/types';

export type ClockTheme = 'dark' | 'light';

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_RE = /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/;

/** Parse #rgb, #rgba, #rrggbb, #rrggbbaa, rgb() and rgba(). Returns null for anything else. */
export function parseColor(input: string): RGBA | null {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (HEX_RE.test(s)) {
    const h = s.slice(1);
    const dup = (c: string) => parseInt(c + c, 16);
    if (h.length === 3 || h.length === 4) {
      return { r: dup(h[0]), g: dup(h[1]), b: dup(h[2]), a: h.length === 4 ? dup(h[3]) / 255 : 1 };
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const m = RGB_RE.exec(s);
  if (!m) return null;
  let a = 1;
  if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  const chan = (v: string) => Math.max(0, Math.min(255, Math.round(parseFloat(v))));
  const clampA = Math.max(0, Math.min(1, Number.isFinite(a) ? a : 1));
  return { r: chan(m[1]), g: chan(m[2]), b: chan(m[3]), a: clampA };
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue = ((h % 360) + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const conv = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [Math.round(conv(hue + 1 / 3) * 255), Math.round(conv(hue) * 255), Math.round(conv(hue - 1 / 3) * 255)];
}

/** Perceived brightness of a colour, 0 (black) .. 1 (white). Alpha is ignored. */
export function luma(c: RGBA): number {
  return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
}

/** Invert lightness, keep hue, saturation and alpha. Returns null if the string is not a colour. */
export function invertLightness(color: string): string | null {
  const c = parseColor(color);
  if (!c) return null;
  const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
  const [r, g, b] = hslToRgb(h, s, 1 - l);
  return `rgba(${r}, ${g}, ${b}, ${Number(c.a.toFixed(3))})`;
}

/** Tone a design is authored in: dark background = dark design, light background = light design. */
export function designTone(design: Design): ClockTheme {
  const bg = design.canvas.background;
  let brightness = 0;
  if (bg.type === 'gradient') {
    const stops = bg.gradient.stops;
    const sum = stops.reduce((acc, st) => {
      const c = parseColor(st.color);
      return acc + (c ? luma(c) : 0);
    }, 0);
    brightness = stops.length ? sum / stops.length : 0;
  } else {
    const c = parseColor(bg.color);
    brightness = c ? luma(c) : 0;
  }
  return brightness > 0.5 ? 'light' : 'dark';
}

/** Shadow colours: in light tone a shadow stays dark (a shadow on paper is still a shadow) and softer. */
function adaptShadowColor(color: string, theme: ClockTheme): string {
  const c = parseColor(color);
  if (!c) return color;
  if (theme === 'light') {
    if (luma(c) > 0.5) return invertLightness(color) ?? color;
    return `rgba(0, 0, 0, ${Number(Math.max(0.06, c.a * 0.3).toFixed(3))})`;
  }
  return luma(c) > 0.55 ? invertLightness(color) ?? color : color;
}

/** Walk any value and rewrite every string that parses as a colour. Other values pass through untouched. */
function mapColors(value: unknown, fn: (color: string, path: string) => string, path = ''): unknown {
  if (typeof value === 'string') return parseColor(value) ? fn(value, path) : value;
  if (Array.isArray(value)) return value.map((v) => mapColors(v, fn, path));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const child = path ? `${path}.${k}` : k;
      out[k] = typeof v === 'string' && parseColor(v) ? fn(v, child) : mapColors(v, fn, child);
    }
    return out;
  }
  return value;
}

const cache = new WeakMap<Design, Partial<Record<ClockTheme, Design>>>();

/**
 * Return the design in the requested tone. If it is already in that tone, the same object is returned.
 * Otherwise a cached adapted copy is returned; the source design is never changed.
 */
export function adaptDesignToTheme(design: Design, theme: ClockTheme): Design {
  if (designTone(design) === theme) return design;
  const hit = cache.get(design);
  if (hit && hit[theme]) return hit[theme] as Design;

  const next = JSON.parse(JSON.stringify(design)) as Design;
  const bg = next.canvas.background;
  const inv = (c: string) => invertLightness(c) ?? c;

  bg.color = inv(bg.color);
  bg.gradient.stops.forEach((st) => {
    st.color = inv(st.color);
  });
  bg.animated.color1 = inv(bg.animated.color1);
  bg.animated.color2 = inv(bg.animated.color2);
  bg.animated.color3 = inv(bg.animated.color3);
  bg.overlay.color = inv(bg.overlay.color);
  if (theme === 'light') {
    bg.vignette = Number((bg.vignette * 0.35).toFixed(3));
    if (bg.overlay.enabled) bg.overlay.opacity = Number((bg.overlay.opacity * 0.5).toFixed(3));
  }

  for (const el of next.elements) {
    el.style = mapColors(el.style, (c, path) => (path === 'shadow.color' ? adaptShadowColor(c, theme) : inv(c))) as typeof el.style;
    el.config = mapColors(el.config, (c) => inv(c)) as Record<string, unknown>;
  }

  const store = hit ?? {};
  store[theme] = next;
  cache.set(design, store);
  return next;
}

/** Effective clock tone from settings: "auto" follows the app theme, otherwise the chosen tone. */
export function resolveClockTheme(settings: Pick<Settings, 'theme' | 'clockTheme'>): ClockTheme {
  const pref = settings.clockTheme ?? 'auto';
  if (pref === 'light' || pref === 'dark') return pref;
  return settings.theme === 'light' ? 'light' : 'dark';
}
