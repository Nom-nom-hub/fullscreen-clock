import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'marketplace', 'submissions', 'designs');

type Pkg = { id: string; design: unknown };

type Rgb = [number, number, number];
type Loose = Record<string, unknown>;

const COLOR_RE = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b|(?:rgba?|hsla?)\([^)]*\)/g;

function hexToRgb(hex: string): Rgb | null {
  const h = hex.replace('#', '');
  if (h.length === 8) {
    // Fully transparent colors are not visible; do not let them split signatures.
    if (parseInt(h.slice(6, 8), 16) === 0) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  if (h.length === 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  return null;
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const light = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** Parse a CSS color (hex, rgb/rgba, hsl/hsla) to RGB with alpha dropped. */
function parseColor(token: string): Rgb | null {
  if (token.startsWith('#')) return hexToRgb(token);
  const m = token.match(/^(rgba?|hsla?)\(([^)]+)\)$/i);
  if (!m) return null;
  const parts = m[2].split(/[,\s/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  if (parts[3] !== undefined) {
    const alpha = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
    if (Number.isFinite(alpha) && alpha <= 0) return null;
  }
  const [a, b, c] = parts;
  if (m[1].toLowerCase().startsWith('rgb')) {
    const num = (v: string, max: number) => (v.endsWith('%') ? (parseFloat(v) / 100) * max : parseFloat(v));
    const r = num(a, 255);
    const g = num(b, 255);
    const bl = num(c, 255);
    if (![r, g, bl].every(Number.isFinite)) return null;
    return [Math.round(r), Math.round(g), Math.round(bl)];
  }
  const h = parseFloat(a);
  const s = parseFloat(b) / 100;
  const l = parseFloat(c) / 100;
  if (![h, s, l].every(Number.isFinite)) return null;
  return hslToRgb(h, s, l);
}

function isChromatic([r, g, b]: Rgb): boolean {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const sat = max === 0 ? 0 : (max - min) / max;
  return sat >= 0.2 && max >= 0.08;
}

function rgbHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function addColorString(value: unknown, out: Set<string>) {
  if (typeof value !== 'string') return;
  for (const m of value.matchAll(COLOR_RE)) {
    const rgb = parseColor(m[0]);
    if (rgb && isChromatic(rgb)) out.add(rgbHex(rgb));
  }
}

function addGradient(value: unknown, out: Set<string>) {
  if (!value || typeof value !== 'object') return;
  const stops = (value as Loose).stops;
  if (!Array.isArray(stops)) return;
  for (const stop of stops) {
    if (stop && typeof stop === 'object') addColorString((stop as Loose).color, out);
  }
}

function addConfigColors(value: unknown, out: Set<string>) {
  if (typeof value === 'string') {
    addColorString(value, out);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) addConfigColors(item, out);
    return;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Loose)) addConfigColors(item, out);
  }
}

/**
 * Chromatic colors that are actually visible in the selected background and visible
 * elements. Inactive background configs (image, video, untouched gradient/animated/shader
 * fields) and hidden elements do not count.
 */
function colorSignature(design: unknown): string {
  const out = new Set<string>();
  const d = (design && typeof design === 'object' ? design : {}) as Loose;
  const canvas = (d.canvas && typeof d.canvas === 'object' ? d.canvas : {}) as Loose;
  const bg = (canvas.background && typeof canvas.background === 'object' ? canvas.background : null) as Loose | null;
  if (bg) {
    switch (bg.type) {
      case 'solid':
        addColorString(bg.color, out);
        break;
      case 'gradient':
        addGradient(bg.gradient, out);
        break;
      case 'animated': {
        const a = (bg.animated && typeof bg.animated === 'object' ? bg.animated : {}) as Loose;
        addColorString(a.color1, out);
        addColorString(a.color2, out);
        addColorString(a.color3, out);
        break;
      }
      case 'shader': {
        const s = (bg.shader && typeof bg.shader === 'object' ? bg.shader : {}) as Loose;
        addColorString(s.color1, out);
        addColorString(s.color2, out);
        addColorString(s.color3, out);
        break;
      }
      case 'image': {
        // With no image source the renderer falls back to a gradient starting at bg.color.
        const img = (bg.image && typeof bg.image === 'object' ? bg.image : {}) as Loose;
        if (!img.src) addColorString(bg.color, out);
        break;
      }
      case 'video': {
        // With no video source the renderer shows bg.color as the backdrop.
        const vid = (bg.video && typeof bg.video === 'object' ? bg.video : {}) as Loose;
        if (!vid.src) addColorString(bg.color, out);
        break;
      }
      default:
        break;
    }
    const overlay = (bg.overlay && typeof bg.overlay === 'object' ? bg.overlay : null) as Loose | null;
    if (overlay?.enabled) addColorString(overlay.color, out);
  }
  const theme = (d.theme && typeof d.theme === 'object' ? d.theme : null) as Loose | null;
  if (theme) addColorString(theme.accent, out);
  const elements = Array.isArray(d.elements) ? d.elements : [];
  for (const raw of elements) {
    if (!raw || typeof raw !== 'object') continue;
    const el = raw as Loose;
    if (el.visible === false) continue;
    const st = (el.style && typeof el.style === 'object' ? el.style : {}) as Loose;
    addColorString(st.color, out);
    addColorString(st.fill, out);
    addGradient(st.colorGradient, out);
    addGradient(st.fillGradient, out);
    const styleBg = (st.background && typeof st.background === 'object' ? st.background : null) as Loose | null;
    if (styleBg?.enabled) {
      addColorString(styleBg.color, out);
      addGradient(styleBg.gradient, out);
    }
    for (const key of ['border', 'shadow', 'glow', 'outline'] as const) {
      const part = (st[key] && typeof st[key] === 'object' ? st[key] : null) as Loose | null;
      if (part?.enabled) addColorString(part.color, out);
    }
    addConfigColors(el.config, out);
  }
  return Array.from(out).sort().join(',');
}

describe('palette signature', () => {
  const base = {
    canvas: { background: { type: 'solid', color: '#000000', gradient: { stops: [{ color: '#ff00ff' }] }, image: {}, video: {}, animated: { color1: '#00ff00' }, shader: {} } },
    elements: [{ visible: true, style: { color: '#336699' }, config: {} }],
    theme: { accent: '#000000' },
  };

  it('includes chromatic rgba() and eight-digit hex colors', () => {
    const a = { ...base, elements: [{ visible: true, style: { color: 'rgba(255, 0, 0, 0.5)' }, config: {} }] };
    const b = { ...base, elements: [{ visible: true, style: { color: '#00ff0080' }, config: {} }] };
    expect(colorSignature(a)).toContain('#ff0000');
    expect(colorSignature(b)).toContain('#00ff00');
    expect(colorSignature(a)).not.toBe(colorSignature(b));
  });

  it('ignores fully transparent colors and includes visible empty image/video backdrops', () => {
    const transparentA = { ...base, elements: [{ visible: true, style: { color: 'rgba(255, 0, 0, 0)' }, config: {} }], theme: {} };
    const transparentB = { ...base, elements: [{ visible: true, style: { color: '#00ff0000' }, config: {} }], theme: {} };
    expect(colorSignature(transparentA)).toBe(colorSignature(transparentB));

    const imageRed = { ...base, canvas: { background: { type: 'image', color: '#ff0000', image: { src: '' } } }, elements: [], theme: {} };
    const imageGreen = { ...base, canvas: { background: { type: 'image', color: '#00ff00', image: { src: '' } } }, elements: [], theme: {} };
    expect(colorSignature(imageRed)).not.toBe(colorSignature(imageGreen));
    const videoRed = { ...base, canvas: { background: { type: 'video', color: '#ff0000', video: { src: '' } } }, elements: [], theme: {} };
    const videoGreen = { ...base, canvas: { background: { type: 'video', color: '#00ff00', video: { src: '' } } }, elements: [], theme: {} };
    expect(colorSignature(videoRed)).not.toBe(colorSignature(videoGreen));
    // A real source covers the fallback colour, so it is not part of the visible palette.
    const imageSrcA = { ...base, canvas: { background: { type: 'image', color: '#ff0000', image: { src: 'a.png' } } }, elements: [], theme: {} };
    const imageSrcB = { ...base, canvas: { background: { type: 'image', color: '#00ff00', image: { src: 'b.png' } } }, elements: [], theme: {} };
    expect(colorSignature(imageSrcA)).toBe(colorSignature(imageSrcB));
  });

  it('ignores colors in inactive background fields and hidden elements', () => {
    const a = { ...base, elements: [{ visible: true, style: { color: '#336699' }, config: {} }] };
    const b = {
      ...base,
      elements: [
        { visible: true, style: { color: '#336699' }, config: {} },
        { visible: false, style: { color: '#ff0000' }, config: {} },
      ],
    };
    expect(colorSignature(b)).toBe(colorSignature(a));
    // A different color only in the inactive gradient/animated fields does not change the signature.
    const c = { ...base, canvas: { background: { ...base.canvas.background, gradient: { stops: [{ color: '#123456' }] }, animated: { color1: '#654321' } } } };
    expect(colorSignature(c)).toBe(colorSignature(a));
  });
});

describe('themed marketplace designs look different in every palette', () => {
  const families = new Map<string, Array<{ id: string; sig: string }>>();
  for (const f of readdirSync(dir).filter((x) => /^fc-.*-(fern|lagoon|indigo|rose)\.json$/.test(x))) {
    const pkg = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Pkg;
    const family = pkg.id.replace(/^fc-/, '').replace(/-(fern|lagoon|indigo|rose)$/, '');
    const list = families.get(family) ?? [];
    list.push({ id: pkg.id, sig: colorSignature(pkg.design) });
    families.set(family, list);
  }

  it('covers all 12 families with 4 palettes each', () => {
    expect(families.size).toBe(12);
    for (const list of families.values()) expect(list.length).toBe(4);
  });

  it('no two palettes in a family share the same visible colours', () => {
    for (const [family, list] of families) {
      const sigs = new Set(list.map((x) => x.sig));
      expect(sigs.size, `${family} has visually identical palettes`).toBe(list.length);
    }
  });
});
