import type { Background, Design, DesignElement, ElementAnimation, ElementStyle, ElementType, GradientStop } from '../schema/types';
import { createDesign, createElement, defaultAnimation, defaultBackground } from '../schema/defaults';
import { applyBuiltinLayoutRules } from '../layout/presetRules';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const T0 = '2026-01-01T00:00:00.000Z';

function grad(angle: number, stops: [string, number][], type: 'linear' | 'radial' = 'linear') {
  return { type, angle, stops: stops.map(([color, position]) => ({ color, position })) as GradientStop[] };
}

const box = (color: string, o: Partial<ElementStyle['background']> = {}): ElementStyle['background'] => ({
  enabled: true,
  color,
  gradient: null,
  borderRadius: 16,
  paddingX: 24,
  paddingY: 16,
  ...o,
});
const border = (color: string, width = 1, radius = 16): ElementStyle['border'] => ({ enabled: true, width, color, radius });
const glow = (color: string, blur = 24, intensity = 1): ElementStyle['glow'] => ({ enabled: true, blur, color, intensity });
const shadow = (o: Partial<ElementStyle['shadow']> = {}): ElementStyle['shadow'] => ({
  enabled: true,
  x: 0,
  y: 8,
  blur: 24,
  spread: 0,
  color: 'rgba(0,0,0,0.45)',
  ...o,
});
const outline = (color: string, width = 1): ElementStyle['outline'] => ({ enabled: true, width, color });

interface Place {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  name?: string;
  rotation?: number;
  opacity?: number;
  anim?: Partial<ElementAnimation>;
}

function el(type: ElementType, cfg: Record<string, unknown>, style: Partial<ElementStyle>, p: Place): DesignElement {
  const e = createElement(type, cfg, style, {
    id: p.id,
    position: { x: p.x, y: p.y },
    size: { width: p.w, height: p.h },
    rotation: p.rotation ?? 0,
    opacity: p.opacity ?? 1,
    z: p.z,
    visible: true,
    locked: false,
    animation: defaultAnimation(p.anim ?? { type: 'fade', duration: 900, delay: 0, loop: false }),
  });
  if (p.name) e.name = p.name;
  return e;
}

function bg(o: Partial<Background>): Background {
  return { ...defaultBackground(), ...o };
}

function preset(key: string, name: string, family: string, description: string, accent: string, background: Background, elements: DesignElement[]): Design {
  const d = createDesign(name, {
    id: `preset-${key}`,
    origin: 'builtin',
    presetKey: key,
    family,
    description,
    createdAt: T0,
    updatedAt: T0,
    canvas: { width: 1920, height: 1080, background },
    elements,
    theme: { accent },
  });
  return d;
}

/* ------------------------------------------------------------------ */
/* 1. Minimal                                                          */
/* ------------------------------------------------------------------ */

const minimal = preset(
  'minimal',
  'Minimal',
  'Minimal',
  'Quiet charcoal, one oversized clock and a single amber accent. The default first impression.',
  '#ffb86b',
  bg({
    type: 'gradient',
    gradient: grad(160, [['#141518', 0], ['#0c0d10', 0.55], ['#080909', 1]]),
    noise: 0.04,
    vignette: 0.22,
  }),
  [
    el('timezone-label', { timezone: 'local', format: 'city', showOffset: true }, {
      fontFamily: 'sans', fontSize: 15, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase', color: '#ffb86b', textAlign: 'left',
    }, { id: 'minimal-tz', name: 'Timezone', x: 290, y: 96, w: 360, h: 32, z: 2, anim: { type: 'fade', duration: 900, delay: 100 } }),
    el('progress', { shape: 'linear', metric: 'day', thickness: 2, trackColor: 'rgba(255,255,255,0.1)', cap: 'round', showLabel: true, labelColor: 'rgba(244,242,238,0.42)', labelSize: 11 }, {
      fontFamily: 'sans', fontSize: 12, fontWeight: 600, letterSpacing: 0.12, color: '#ffb86b', textAlign: 'right',
    }, { id: 'minimal-progress', name: 'Day progress', x: 1670, y: 96, w: 240, h: 48, z: 2, anim: { type: 'fade', duration: 900, delay: 200 } }),
    el('digital-clock', {
      hourCycle: 'inherit', showSeconds: false, leadingZero: true, separator: ':', separatorBlink: false, digitSpacing: -0.01, timezone: 'local',
    }, {
      fontFamily: 'sans', fontSize: 320, fontWeight: 200, letterSpacing: -0.04, color: '#f4f2ee', textAlign: 'center',
    }, { id: 'minimal-clock', name: 'Main clock', x: 960, y: 478, w: 900, h: 380, z: 3, anim: { type: 'fade', duration: 1200, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'solid' }, {
      fill: 'rgba(244,242,238,0.16)', color: 'rgba(244,242,238,0.16)',
    }, { id: 'minimal-rule', name: 'Rule', x: 960, y: 668, w: 110, h: 2, z: 2, anim: { type: 'fade', duration: 900, delay: 250 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 26, fontWeight: 500, letterSpacing: 0.32, textTransform: 'uppercase', color: 'rgba(244,242,238,0.58)', textAlign: 'center',
    }, { id: 'minimal-date', name: 'Date', x: 960, y: 718, w: 640, h: 44, z: 2, anim: { type: 'fade', duration: 900, delay: 350 } }),
    el('text', { text: 'FULLSCREEN CLOCK' }, {
      fontFamily: 'sans', fontSize: 12, fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', color: 'rgba(244,242,238,0.28)', textAlign: 'center',
    }, { id: 'minimal-signature', name: 'Signature', x: 960, y: 990, w: 420, h: 24, z: 2, anim: { type: 'fade', duration: 900, delay: 500 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 2. Midnight                                                         */
/* ------------------------------------------------------------------ */

const midnight = preset(
  'midnight',
  'Midnight',
  'Midnight',
  'Deep navy night sky, a thin luminous clock with an amber second hand and an italic serif date.',
  '#ffb86b',
  bg({
    type: 'gradient',
    gradient: grad(180, [['#0d1730', 0], ['#060b18', 0.5], ['#010204', 1]], 'radial'),
    vignette: 0.3,
    noise: 0.03,
  }),
  [
    el('timezone-label', { timezone: 'local', format: 'city', showOffset: true }, {
      fontFamily: 'sans', fontSize: 17, fontWeight: 600, letterSpacing: 0.38, textTransform: 'uppercase', color: 'rgba(226,234,255,0.5)', textAlign: 'center',
    }, { id: 'midnight-tz', name: 'Timezone', x: 960, y: 322, w: 420, h: 32, z: 2, anim: { type: 'fade', duration: 1000, delay: 100 } }),
    el('digital-clock', {
      hourCycle: 'inherit', showSeconds: true, leadingZero: true, separator: ':', separatorBlink: false, digitSpacing: 0.02, timezone: 'local',
      hourColor: '#f4f7ff', minuteColor: '#f4f7ff', secondColor: '#ffb86b',
    }, {
      fontFamily: 'sans', fontSize: 188, fontWeight: 200, letterSpacing: -0.02, color: '#f4f7ff', textAlign: 'center',
      glow: glow('#ffb86b', 42, 0.3),
    }, { id: 'midnight-clock', name: 'Main clock', x: 960, y: 492, w: 920, h: 240, z: 3, anim: { type: 'fade', duration: 1300, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'solid' }, {
      fill: 'rgba(255,184,107,0.55)', color: 'rgba(255,184,107,0.55)',
    }, { id: 'midnight-rule', name: 'Gold rule', x: 960, y: 628, w: 150, h: 2, z: 2, anim: { type: 'fade', duration: 900, delay: 300 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'elegant', fontSize: 36, fontWeight: 400, fontStyle: 'italic', letterSpacing: 0.04, textTransform: 'none', color: 'rgba(226,234,255,0.78)', textAlign: 'center',
    }, { id: 'midnight-date', name: 'Date', x: 960, y: 692, w: 780, h: 56, z: 2, anim: { type: 'fade', duration: 1000, delay: 350 } }),
    el('progress', { shape: 'linear', metric: 'year', thickness: 2, trackColor: 'rgba(226,234,255,0.1)', cap: 'round', showLabel: true, labelColor: 'rgba(226,234,255,0.4)', labelSize: 11 }, {
      fontFamily: 'sans', fontSize: 12, fontWeight: 600, letterSpacing: 0.2, color: '#ffb86b', textAlign: 'center',
    }, { id: 'midnight-year', name: 'Year progress', x: 960, y: 960, w: 320, h: 46, z: 2, anim: { type: 'fade', duration: 1000, delay: 600 } }),
    el('utc-offset', { timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 14, fontWeight: 600, letterSpacing: 0.22, textTransform: 'uppercase', color: 'rgba(226,234,255,0.34)', textAlign: 'left',
    }, { id: 'midnight-utc', name: 'UTC offset', x: 250, y: 1004, w: 220, h: 28, z: 2, anim: { type: 'fade', duration: 1000, delay: 700 } }),
    el('text', { text: 'LOCAL TIME' }, {
      fontFamily: 'sans', fontSize: 14, fontWeight: 600, letterSpacing: 0.22, textTransform: 'uppercase', color: 'rgba(226,234,255,0.34)', textAlign: 'right',
    }, { id: 'midnight-note', name: 'Note', x: 1670, y: 1004, w: 260, h: 28, z: 2, anim: { type: 'fade', duration: 1000, delay: 700 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 3. Studio                                                           */
/* ------------------------------------------------------------------ */

const studio = preset(
  'studio',
  'Studio',
  'Studio',
  'Swiss editorial grid on warm paper: heavy black clock, red rule, week number and local offset.',
  '#e2332b',
  bg({
    type: 'gradient',
    gradient: grad(135, [['#f2efe8', 0], ['#e6e2d9', 1]]),
    noise: 0.05,
    vignette: 0.06,
  }),
  [
    el('text', { text: 'STUDIO' }, {
      fontFamily: 'sans', fontSize: 20, fontWeight: 800, letterSpacing: 0.3, textTransform: 'uppercase', color: '#111111', textAlign: 'left',
    }, { id: 'studio-mark', name: 'Masthead', x: 230, y: 112, w: 260, h: 30, z: 2, anim: { type: 'fade', duration: 800, delay: 0 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-GB', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 22, fontWeight: 600, letterSpacing: 0.04, textTransform: 'uppercase', color: '#111111', textAlign: 'right',
    }, { id: 'studio-date-top', name: 'Date (top)', x: 1640, y: 112, w: 420, h: 32, z: 2, anim: { type: 'fade', duration: 800, delay: 100 } }),
    el('divider', { orientation: 'vertical', thickness: 12, style: 'solid' }, {
      fill: '#e2332b', color: '#e2332b',
    }, { id: 'studio-bar', name: 'Red bar', x: 134, y: 476, w: 12, h: 300, z: 2, anim: { type: 'slide', duration: 900, delay: 150, direction: 'up', intensity: 30 } }),
    el('digital-clock', {
      hourCycle: 'inherit', showSeconds: false, leadingZero: true, separator: ':', separatorBlink: false, digitSpacing: -0.015, timezone: 'local',
    }, {
      fontFamily: 'sans', fontSize: 300, fontWeight: 800, letterSpacing: -0.05, color: '#111111', textAlign: 'left',
    }, { id: 'studio-clock', name: 'Main clock', x: 680, y: 462, w: 960, h: 360, z: 3, anim: { type: 'fade', duration: 1000, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'solid' }, {
      fill: '#111111', color: '#111111',
    }, { id: 'studio-rule', name: 'Rule', x: 660, y: 652, w: 940, h: 2, z: 2, anim: { type: 'fade', duration: 900, delay: 250 } }),
    el('date', { part: 'full', format: 'short', locale: 'en-GB', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 26, fontWeight: 600, letterSpacing: 0.08, textTransform: 'uppercase', color: '#111111', textAlign: 'left',
    }, { id: 'studio-date', name: 'Date', x: 470, y: 706, w: 560, h: 40, z: 2, anim: { type: 'fade', duration: 900, delay: 300 } }),
    el('date', { part: 'week-number', locale: 'en-GB', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 22, fontWeight: 700, letterSpacing: 0.16, textTransform: 'uppercase', color: '#111111', textAlign: 'left',
    }, { id: 'studio-week', name: 'Week number', x: 1000, y: 706, w: 260, h: 32, z: 2, anim: { type: 'fade', duration: 900, delay: 350 } }),
    el('date', { part: 'day-of-year', locale: 'en-GB', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 16, fontWeight: 600, letterSpacing: 0.16, textTransform: 'uppercase', color: 'rgba(17,17,17,0.55)', textAlign: 'left',
    }, { id: 'studio-doy', name: 'Day of year', x: 1000, y: 744, w: 260, h: 26, z: 2, anim: { type: 'fade', duration: 900, delay: 400 } }),
    el('timezone-label', { timezone: 'Europe/Zurich', format: 'city', showOffset: true }, {
      fontFamily: 'sans', fontSize: 18, fontWeight: 700, letterSpacing: 0.2, textTransform: 'uppercase', color: '#111111', textAlign: 'right',
    }, { id: 'studio-tz', name: 'Timezone', x: 1640, y: 850, w: 320, h: 30, z: 2, anim: { type: 'fade', duration: 900, delay: 450 } }),
    el('progress', { shape: 'linear', metric: 'day', thickness: 3, trackColor: 'rgba(17,17,17,0.12)', cap: 'round', showLabel: true, labelColor: '#111111', labelSize: 13 }, {
      fontFamily: 'sans', fontSize: 13, fontWeight: 700, letterSpacing: 0.14, color: '#e2332b', textAlign: 'right',
    }, { id: 'studio-progress', name: 'Day progress', x: 1640, y: 900, w: 320, h: 50, z: 2, anim: { type: 'fade', duration: 900, delay: 500 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 4. Luxury                                                           */
/* ------------------------------------------------------------------ */

const goldText = grad(135, [['#f9e7b6', 0], ['#d9b36c', 0.42], ['#b08545', 0.72], ['#eed08f', 1]]);

const luxury = preset(
  'luxury',
  'Luxury',
  'Luxury',
  'Near-black salon wall, gold-gradient serif numerals and wide-tracked engraved labels.',
  '#d9b36c',
  bg({
    type: 'gradient',
    gradient: grad(180, [['#0d0b09', 0], ['#070605', 0.6], ['#030303', 1]]),
    vignette: 0.4,
    noise: 0.05,
  }),
  [
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(185,151,91,0.6)', color: 'rgba(185,151,91,0.6)',
    }, { id: 'luxury-rule-l', name: 'Rule left', x: 700, y: 124, w: 120, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 100 } }),
    el('text', { text: 'MAISON HORLOGÈRE' }, {
      fontFamily: 'elegant', fontSize: 16, fontWeight: 500, letterSpacing: 0.55, textTransform: 'uppercase', color: '#c2a165', textAlign: 'center',
    }, { id: 'luxury-mark', name: 'Masthead', x: 960, y: 124, w: 360, h: 28, z: 2, anim: { type: 'fade', duration: 900, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(185,151,91,0.6)', color: 'rgba(185,151,91,0.6)',
    }, { id: 'luxury-rule-r', name: 'Rule right', x: 1220, y: 124, w: 120, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 100 } }),
    el('digital-clock', {
      hourCycle: 'inherit', showSeconds: false, leadingZero: true, separator: ':', separatorBlink: false, digitSpacing: 0.0, timezone: 'local',
    }, {
      fontFamily: 'elegant', fontSize: 300, fontWeight: 400, letterSpacing: 0.02, color: '#e8c987', colorGradient: goldText, textAlign: 'center',
      glow: glow('#c9a35a', 26, 0.22),
    }, { id: 'luxury-clock', name: 'Main clock', x: 960, y: 468, w: 1040, h: 360, z: 3, anim: { type: 'fade', duration: 1500, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'solid' }, {
      fill: '#b9975b', color: '#b9975b',
    }, { id: 'luxury-rule-center', name: 'Diamond rule', x: 960, y: 640, w: 64, h: 2, z: 2, anim: { type: 'fade', duration: 900, delay: 300 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'elegant', fontSize: 34, fontWeight: 400, letterSpacing: 0.24, textTransform: 'uppercase', color: '#d8c7a3', textAlign: 'center',
    }, { id: 'luxury-date', name: 'Date', x: 960, y: 706, w: 900, h: 52, z: 2, anim: { type: 'fade', duration: 1000, delay: 350 } }),
    el('text', { text: 'MIDNIGHT EDITION · EST. MMXXVI' }, {
      fontFamily: 'sans', fontSize: 13, fontWeight: 500, letterSpacing: 0.46, textTransform: 'uppercase', color: 'rgba(216,199,163,0.5)', textAlign: 'center',
    }, { id: 'luxury-edition', name: 'Edition', x: 960, y: 768, w: 640, h: 24, z: 2, anim: { type: 'fade', duration: 1000, delay: 450 } }),
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(185,151,91,0.24)', color: 'rgba(185,151,91,0.24)',
    }, { id: 'luxury-rule-bottom', name: 'Bottom rule', x: 960, y: 932, w: 1300, h: 1, z: 2, anim: { type: 'fade', duration: 1000, delay: 500 } }),
    el('utc-offset', { timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 13, fontWeight: 600, letterSpacing: 0.24, textTransform: 'uppercase', color: 'rgba(216,199,163,0.48)', textAlign: 'left',
    }, { id: 'luxury-utc', name: 'UTC offset', x: 250, y: 968, w: 220, h: 26, z: 2, anim: { type: 'fade', duration: 1000, delay: 600 } }),
    el('timezone-label', { timezone: 'Europe/Paris', format: 'city', showOffset: false }, {
      fontFamily: 'sans', fontSize: 13, fontWeight: 600, letterSpacing: 0.24, textTransform: 'uppercase', color: 'rgba(216,199,163,0.48)', textAlign: 'right',
    }, { id: 'luxury-tz', name: 'Maison city', x: 1670, y: 968, w: 240, h: 26, z: 2, anim: { type: 'fade', duration: 1000, delay: 600 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 5. Retro                                                            */
/* ------------------------------------------------------------------ */

const retro = preset(
  'retro',
  'Retro',
  'Retro',
  'Synthwave sunset: neon mono clock, glowing sun disc, scanlines and a magenta horizon.',
  '#ff2e88',
  bg({
    type: 'gradient',
    gradient: grad(180, [['#160a36', 0], ['#3c1168', 0.42], ['#7d1a7e', 0.68], ['#d8386e', 0.86], ['#ff8a5c', 1]]),
    scanlines: 0.32,
    vignette: 0.32,
    noise: 0.04,
  }),
  [
    el('shape', { shape: 'circle', strokeWidth: 0, strokeColor: '#ffffff' }, {
      fill: '#ff9a3c', fillGradient: grad(180, [['#ffe66d', 0], ['#ffb347', 0.42], ['#ff5c8a', 0.78], ['#ff2e88', 1]]), color: '#ff9a3c',
    }, { id: 'retro-sun', name: 'Sun', x: 960, y: 478, w: 440, h: 440, z: 1, opacity: 0.94, anim: { type: 'fade', duration: 1400, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'solid' }, {
      fill: '#6ff3ff', color: '#6ff3ff',
    }, { id: 'retro-horizon', name: 'Horizon', x: 960, y: 706, w: 1660, h: 2, z: 2, opacity: 0.6, anim: { type: 'fade', duration: 1000, delay: 200 } }),
    el('text', { text: 'NEON CITY · 1986' }, {
      fontFamily: 'mono', fontSize: 22, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: '#6ff3ff', textAlign: 'center',
      glow: glow('#6ff3ff', 18, 0.55),
    }, { id: 'retro-title', name: 'Title', x: 960, y: 172, w: 760, h: 36, z: 3, anim: { type: 'fade', duration: 1000, delay: 100 } }),
    el('digital-clock', {
      hourCycle: 'inherit', showSeconds: true, leadingZero: true, ampm: true, separator: ':', separatorBlink: false, digitSpacing: 0.02, timezone: 'local',
      hourColor: '#ff7ad9', minuteColor: '#6ff3ff', secondColor: '#ffe66d',
    }, {
      fontFamily: 'mono', fontSize: 150, fontWeight: 800, letterSpacing: 0.01, color: '#fff7fb', textAlign: 'center',
      glow: glow('#ff2e88', 30, 0.7),
    }, { id: 'retro-clock', name: 'Main clock', x: 960, y: 478, w: 1040, h: 220, z: 3, anim: { type: 'scale', duration: 1100, delay: 100 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'mono', fontSize: 24, fontWeight: 600, letterSpacing: 0.22, textTransform: 'uppercase', color: '#ffe66d', textAlign: 'center',
      glow: glow('#ff8a3c', 16, 0.4),
    }, { id: 'retro-date', name: 'Date', x: 960, y: 770, w: 900, h: 40, z: 3, anim: { type: 'fade', duration: 1000, delay: 350 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'gradient' }, {
      fill: '#6ff3ff', color: '#6ff3ff',
    }, { id: 'retro-rule', name: 'Neon rule', x: 960, y: 818, w: 460, h: 2, z: 3, anim: { type: 'fade', duration: 1000, delay: 450 } }),
    el('timezone-label', { timezone: 'America/Los_Angeles', format: 'city', showOffset: true }, {
      fontFamily: 'mono', fontSize: 16, fontWeight: 700, letterSpacing: 0.28, textTransform: 'uppercase', color: '#6ff3ff', textAlign: 'center',
    }, { id: 'retro-tz', name: 'Timezone', x: 960, y: 866, w: 520, h: 30, z: 3, anim: { type: 'fade', duration: 1000, delay: 500 } }),
    el('text', { text: 'OUTRUN · MMXXVI' }, {
      fontFamily: 'mono', fontSize: 12, fontWeight: 600, letterSpacing: 0.56, textTransform: 'uppercase', color: 'rgba(255,247,251,0.45)', textAlign: 'center',
    }, { id: 'retro-outrun', name: 'Footer', x: 960, y: 1002, w: 460, h: 24, z: 3, anim: { type: 'fade', duration: 1000, delay: 650 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 6. Terminal                                                         */
/* ------------------------------------------------------------------ */

const terminal = preset(
  'terminal',
  'Terminal',
  'Terminal',
  'Phosphor-green monospace on black glass with scanlines, a binary strip and clock-engine readouts.',
  '#7df9c7',
  bg({
    type: 'gradient',
    gradient: grad(180, [['#08130d', 0], ['#030705', 0.6], ['#010302', 1]]),
    scanlines: 0.42,
    vignette: 0.34,
    noise: 0.05,
  }),
  [
    el('text', { text: '$ ./clock --now' }, {
      fontFamily: 'mono', fontSize: 20, fontWeight: 600, letterSpacing: 0.02, textTransform: 'none', color: '#3ddc84', textAlign: 'left',
    }, { id: 'terminal-prompt', name: 'Prompt', x: 370, y: 112, w: 460, h: 32, z: 2, anim: { type: 'fade', duration: 700, delay: 0 } }),
    el('utc-offset', { timezone: 'local' }, {
      fontFamily: 'mono', fontSize: 18, fontWeight: 600, letterSpacing: 0.12, textTransform: 'uppercase', color: '#3ddc84', textAlign: 'right',
    }, { id: 'terminal-utc', name: 'UTC offset', x: 1680, y: 112, w: 220, h: 30, z: 2, anim: { type: 'fade', duration: 700, delay: 100 } }),
    el('digital-clock', {
      hourCycle: 'inherit', showSeconds: true, leadingZero: true, separator: ':', separatorBlink: true, digitSpacing: 0.03, timezone: 'local',
      hourColor: '#7df9c7', minuteColor: '#a9ffe0', secondColor: 'rgba(125,249,199,0.62)',
    }, {
      fontFamily: 'mono', fontSize: 200, fontWeight: 700, letterSpacing: 0.0, color: '#7df9c7', textAlign: 'center',
      glow: glow('#3ddc84', 26, 0.5),
    }, { id: 'terminal-clock', name: 'Main clock', x: 960, y: 452, w: 1100, h: 250, z: 3, anim: { type: 'fade', duration: 900, delay: 0 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'mono', fontSize: 24, fontWeight: 600, letterSpacing: 0.16, textTransform: 'uppercase', color: 'rgba(125,249,199,0.82)', textAlign: 'center',
    }, { id: 'terminal-date', name: 'Date', x: 960, y: 618, w: 900, h: 40, z: 2, anim: { type: 'fade', duration: 900, delay: 250 } }),
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'dashed' }, {
      fill: 'rgba(125,249,199,0.3)', color: 'rgba(125,249,199,0.3)',
    }, { id: 'terminal-rule', name: 'Dashed rule', x: 960, y: 660, w: 900, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 300 } }),
    el('binary-clock', {
      timezone: 'local', showSeconds: false, representation: 'bcd', dotSize: 20, gap: 8, showLabels: true, onColor: '#7df9c7', offColor: 'rgba(125,249,199,0.1)', labelColor: '#3ddc84',
    }, {
      fontFamily: 'mono', fontSize: 13, fontWeight: 600, letterSpacing: 0.1, color: '#3ddc84', textAlign: 'left',
    }, { id: 'terminal-binary', name: 'Binary strip', x: 260, y: 822, w: 220, h: 180, z: 3, anim: { type: 'fade', duration: 900, delay: 400 } }),
    el('text', { text: '> BCD · SYSTEM NOMINAL' }, {
      fontFamily: 'mono', fontSize: 13, fontWeight: 500, letterSpacing: 0.2, textTransform: 'uppercase', color: 'rgba(125,249,199,0.45)', textAlign: 'left',
    }, { id: 'terminal-note', name: 'Note', x: 300, y: 950, w: 360, h: 24, z: 2, anim: { type: 'fade', duration: 900, delay: 500 } }),
    el('timezone-label', { timezone: 'UTC', format: 'zone', showOffset: true }, {
      fontFamily: 'mono', fontSize: 16, fontWeight: 600, letterSpacing: 0.16, textTransform: 'uppercase', color: '#3ddc84', textAlign: 'right',
    }, { id: 'terminal-zone', name: 'Zone', x: 1640, y: 790, w: 320, h: 28, z: 2, anim: { type: 'fade', duration: 900, delay: 450 } }),
    el('progress', { shape: 'linear', metric: 'day', thickness: 2, trackColor: 'rgba(125,249,199,0.12)', cap: 'round', showLabel: true, labelColor: '#3ddc84', labelSize: 12 }, {
      fontFamily: 'mono', fontSize: 12, fontWeight: 600, letterSpacing: 0.14, color: '#7df9c7', textAlign: 'right',
    }, { id: 'terminal-progress', name: 'Day progress', x: 1430, y: 846, w: 420, h: 46, z: 2, anim: { type: 'fade', duration: 900, delay: 500 } }),
    el('text', { text: 'LOCAL NODE' }, {
      fontFamily: 'mono', fontSize: 13, fontWeight: 500, letterSpacing: 0.2, textTransform: 'uppercase', color: 'rgba(125,249,199,0.45)', textAlign: 'right',
    }, { id: 'terminal-node', name: 'Node', x: 1640, y: 918, w: 320, h: 24, z: 2, anim: { type: 'fade', duration: 900, delay: 550 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 7. Futuristic                                                       */
/* ------------------------------------------------------------------ */

const futuristic = preset(
  'futuristic',
  'Futuristic',
  'Futuristic',
  'HUD telemetry over an animated grid: cyan mono time, twin progress rings and world clocks.',
  '#5fd7ff',
  bg({
    type: 'animated',
    color: '#050b16',
    animated: { kind: 'grid', speed: 0.5, color1: '#071426', color2: '#0e3b5c', color3: '#4de1ff' },
    overlay: { enabled: true, color: '#020811', opacity: 0.42 },
    vignette: 0.34,
    noise: 0.05,
  }),
  [
    el('text', { text: 'CHRONO // HUD-01' }, {
      fontFamily: 'mono', fontSize: 16, fontWeight: 700, letterSpacing: 0.34, textTransform: 'uppercase', color: '#5fd7ff', textAlign: 'left',
    }, { id: 'future-title', name: 'Title', x: 330, y: 100, w: 420, h: 28, z: 2, anim: { type: 'fade', duration: 800, delay: 0 } }),
    el('utc-offset', { timezone: 'local' }, {
      fontFamily: 'mono', fontSize: 16, fontWeight: 600, letterSpacing: 0.2, textTransform: 'uppercase', color: '#5fd7ff', textAlign: 'right',
    }, { id: 'future-utc', name: 'UTC offset', x: 1680, y: 100, w: 240, h: 28, z: 2, anim: { type: 'fade', duration: 800, delay: 100 } }),
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(95,215,255,0.22)', color: 'rgba(95,215,255,0.22)',
    }, { id: 'future-rule-top', name: 'Top rule', x: 960, y: 146, w: 1680, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 150 } }),
    el('progress', { shape: 'circular', metric: 'year', thickness: 5, trackColor: 'rgba(95,215,255,0.12)', cap: 'round', showLabel: true, labelColor: '#e9fbff', labelSize: 13 }, {
      fontFamily: 'mono', fontSize: 14, fontWeight: 600, letterSpacing: 0.04, color: '#5fd7ff', textAlign: 'center',
    }, { id: 'future-ring-year', name: 'Year ring', x: 300, y: 520, w: 200, h: 200, z: 3, anim: { type: 'scale', duration: 1100, delay: 200 } }),
    el('progress', { shape: 'circular', metric: 'day', thickness: 5, trackColor: 'rgba(255,184,107,0.14)', cap: 'round', showLabel: true, labelColor: '#e9fbff', labelSize: 13 }, {
      fontFamily: 'mono', fontSize: 14, fontWeight: 600, letterSpacing: 0.04, color: '#ffb86b', textAlign: 'center',
    }, { id: 'future-ring-day', name: 'Day ring', x: 1620, y: 520, w: 200, h: 200, z: 3, anim: { type: 'scale', duration: 1100, delay: 300 } }),
    el('digital-clock', {
      hourCycle: 'inherit', showSeconds: true, leadingZero: true, separator: ':', separatorBlink: false, digitSpacing: 0.03, timezone: 'local',
      hourColor: '#e9fbff', minuteColor: '#e9fbff', secondColor: '#5fd7ff',
    }, {
      fontFamily: 'mono', fontSize: 210, fontWeight: 300, letterSpacing: 0.05, color: '#e9fbff', textAlign: 'center',
      glow: glow('#4de1ff', 30, 0.3),
    }, { id: 'future-clock', name: 'Main clock', x: 960, y: 470, w: 1280, h: 270, z: 3, anim: { type: 'fade', duration: 1100, delay: 0 } }),
    el('date', { part: 'full', format: 'medium', locale: 'en-GB', timezone: 'local' }, {
      fontFamily: 'mono', fontSize: 24, fontWeight: 600, letterSpacing: 0.22, textTransform: 'uppercase', color: '#9adfff', textAlign: 'center',
    }, { id: 'future-date', name: 'Date', x: 960, y: 642, w: 900, h: 38, z: 2, anim: { type: 'fade', duration: 900, delay: 300 } }),
    el('timezone-label', { timezone: 'UTC', format: 'zone', showOffset: true }, {
      fontFamily: 'mono', fontSize: 14, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase', color: 'rgba(154,223,255,0.55)', textAlign: 'center',
    }, { id: 'future-zone', name: 'System zone', x: 960, y: 692, w: 520, h: 26, z: 2, anim: { type: 'fade', duration: 900, delay: 400 } }),
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(95,215,255,0.22)', color: 'rgba(95,215,255,0.22)',
    }, { id: 'future-rule-bottom', name: 'Bottom rule', x: 960, y: 760, w: 1680, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 450 } }),
    el('timezone-clock', { timezone: 'Asia/Tokyo', city: 'Tokyo', hourCycle: 'inherit', showSeconds: false, showDate: false, showOffset: false, separator: ':' }, {
      fontFamily: 'mono', fontSize: 46, fontWeight: 500, letterSpacing: 0.04, textTransform: 'uppercase', color: '#5fd7ff', textAlign: 'center',
    }, { id: 'future-tokyo', name: 'Tokyo', x: 640, y: 858, w: 320, h: 150, z: 3, anim: { type: 'fade', duration: 900, delay: 500 } }),
    el('timezone-clock', { timezone: 'America/New_York', city: 'New York', hourCycle: 'inherit', showSeconds: false, showDate: false, showOffset: false, separator: ':' }, {
      fontFamily: 'mono', fontSize: 46, fontWeight: 500, letterSpacing: 0.04, textTransform: 'uppercase', color: '#5fd7ff', textAlign: 'center',
    }, { id: 'future-ny', name: 'New York', x: 1280, y: 858, w: 320, h: 150, z: 3, anim: { type: 'fade', duration: 900, delay: 600 } }),
    el('text', { text: 'Orbital standard · sector 07' }, {
      fontFamily: 'mono', fontSize: 12, fontWeight: 500, letterSpacing: 0.42, textTransform: 'uppercase', color: 'rgba(154,223,255,0.4)', textAlign: 'center',
    }, { id: 'future-footer', name: 'Footer', x: 960, y: 1004, w: 560, h: 22, z: 2, anim: { type: 'fade', duration: 900, delay: 700 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 8. Analog Classic                                                   */
/* ------------------------------------------------------------------ */

const analogClassic = preset(
  'analog-classic',
  'Analog Classic',
  'Analog Classic',
  'Cream enamel dial with Roman numerals, brass bezel and a sweeping red second hand on walnut.',
  '#d9b77a',
  bg({
    type: 'gradient',
    gradient: grad(160, [['#302117', 0], ['#1b120c', 0.55], ['#0c0705', 1]]),
    noise: 0.07,
    vignette: 0.44,
  }),
  [
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(185,151,91,0.5)', color: 'rgba(185,151,91,0.5)',
    }, { id: 'analog-rule-l', name: 'Rule left', x: 610, y: 126, w: 130, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 100 } }),
    el('text', { text: 'FULLSCREEN & CO.' }, {
      fontFamily: 'elegant', fontSize: 22, fontWeight: 600, letterSpacing: 0.45, textTransform: 'uppercase', color: '#d9b77a', textAlign: 'center',
    }, { id: 'analog-brand', name: 'Brand', x: 960, y: 122, w: 420, h: 32, z: 2, anim: { type: 'fade', duration: 1000, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(185,151,91,0.5)', color: 'rgba(185,151,91,0.5)',
    }, { id: 'analog-rule-r', name: 'Rule right', x: 1310, y: 126, w: 130, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 100 } }),
    el('text', { text: 'GENÈVE · DEPUIS 1892' }, {
      fontFamily: 'sans', fontSize: 12, fontWeight: 600, letterSpacing: 0.52, textTransform: 'uppercase', color: 'rgba(217,183,122,0.62)', textAlign: 'center',
    }, { id: 'analog-sub', name: 'Sub brand', x: 960, y: 166, w: 420, h: 22, z: 2, anim: { type: 'fade', duration: 1000, delay: 150 } }),
    el('analog-clock', {
      timezone: 'local', dialColor: '#f5ecd8', dialGradient: null,
      borderWidth: 5, borderColor: '#b8894a', ticks: 'all', tickCount: 60, tickColor: '#2b1d12',
      numerals: 'roman', numeralColor: '#2b1d12', numeralSize: 11.5,
      hourHand: 'rounded', minuteHand: 'rounded', secondHand: 'needle',
      hourColor: '#2b1d12', minuteColor: '#2b1d12', secondColor: '#b5322a', pivotColor: '#b8894a',
      secondMode: 'smooth', direction: 'cw', shadow: true, periodIndicator: 'auto',
    }, {
      fontFamily: 'serif', fontSize: 40, color: '#2b1d12', textAlign: 'center',
      shadow: shadow({ x: 0, y: 24, blur: 60, color: 'rgba(0,0,0,0.55)' }),
    }, { id: 'analog-dial', name: 'Dial', x: 960, y: 562, w: 640, h: 640, z: 3, anim: { type: 'scale', duration: 1200, delay: 100 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'serif', fontSize: 26, fontWeight: 500, letterSpacing: 0.18, textTransform: 'uppercase', color: '#e9d6b0', textAlign: 'center',
    }, { id: 'analog-date', name: 'Date', x: 960, y: 948, w: 800, h: 40, z: 2, anim: { type: 'fade', duration: 1000, delay: 450 } }),
    el('timezone-label', { timezone: 'Europe/Zurich', format: 'city', showOffset: true }, {
      fontFamily: 'sans', fontSize: 14, fontWeight: 600, letterSpacing: 0.28, textTransform: 'uppercase', color: 'rgba(217,183,122,0.58)', textAlign: 'left',
    }, { id: 'analog-tz', name: 'Timezone', x: 250, y: 1008, w: 280, h: 26, z: 2, anim: { type: 'fade', duration: 900, delay: 550 } }),
    el('utc-offset', { timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 14, fontWeight: 600, letterSpacing: 0.28, textTransform: 'uppercase', color: 'rgba(217,183,122,0.58)', textAlign: 'right',
    }, { id: 'analog-utc', name: 'UTC offset', x: 1670, y: 1008, w: 240, h: 26, z: 2, anim: { type: 'fade', duration: 900, delay: 550 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 9. Flip Studio                                                      */
/* ------------------------------------------------------------------ */

const flipStudio = preset(
  'flip-studio',
  'Flip Studio',
  'Flip Studio',
  'Warm dark studio with large split-flap cards, brass accents and full time labels.',
  '#c9a36b',
  bg({
    type: 'gradient',
    gradient: grad(170, [['#201c17', 0], ['#13110e', 0.55], ['#0a0908', 1]]),
    noise: 0.06,
    vignette: 0.38,
  }),
  [
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(201,163,107,0.55)', color: 'rgba(201,163,107,0.55)',
    }, { id: 'flip-rule-l', name: 'Rule left', x: 700, y: 140, w: 90, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 100 } }),
    el('text', { text: 'FLIP STUDIO' }, {
      fontFamily: 'sans', fontSize: 16, fontWeight: 700, letterSpacing: 0.52, textTransform: 'uppercase', color: '#c9a36b', textAlign: 'center',
    }, { id: 'flip-title', name: 'Title', x: 960, y: 140, w: 360, h: 28, z: 2, anim: { type: 'fade', duration: 900, delay: 0 } }),
    el('divider', { orientation: 'horizontal', thickness: 1, style: 'solid' }, {
      fill: 'rgba(201,163,107,0.55)', color: 'rgba(201,163,107,0.55)',
    }, { id: 'flip-rule-r', name: 'Rule right', x: 1220, y: 140, w: 90, h: 1, z: 2, anim: { type: 'fade', duration: 900, delay: 100 } }),
    el('flip-clock', {
      hourCycle: 'inherit', showSeconds: true, showLabels: true, cardColor: '#1a1b1f', flapColor: '#25262c', digitColor: '#f3ead8', hingeColor: 'rgba(0,0,0,0.55)', gap: 10, timezone: 'local',
    }, {
      fontFamily: 'sans', fontSize: 210, fontWeight: 700, color: '#f3ead8', textAlign: 'center',
    }, { id: 'flip-clock', name: 'Flip clock', x: 960, y: 506, w: 1140, h: 356, z: 3, anim: { type: 'fade', duration: 1000, delay: 100 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'solid' }, {
      fill: 'rgba(201,163,107,0.8)', color: 'rgba(201,163,107,0.8)',
    }, { id: 'flip-rule-center', name: 'Center rule', x: 960, y: 724, w: 80, h: 2, z: 2, anim: { type: 'fade', duration: 900, delay: 300 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 28, fontWeight: 500, letterSpacing: 0.28, textTransform: 'uppercase', color: 'rgba(243,234,216,0.76)', textAlign: 'center',
    }, { id: 'flip-date', name: 'Date', x: 960, y: 772, w: 900, h: 42, z: 2, anim: { type: 'fade', duration: 900, delay: 350 } }),
    el('timezone-label', { timezone: 'Europe/Amsterdam', format: 'city', showOffset: true }, {
      fontFamily: 'sans', fontSize: 15, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase', color: 'rgba(201,163,107,0.86)', textAlign: 'center',
    }, { id: 'flip-tz', name: 'Timezone', x: 960, y: 838, w: 520, h: 28, z: 2, anim: { type: 'fade', duration: 900, delay: 450 } }),
    el('progress', { shape: 'linear', metric: 'year', thickness: 2, trackColor: 'rgba(243,234,216,0.12)', cap: 'round', showLabel: true, labelColor: 'rgba(243,234,216,0.48)', labelSize: 11 }, {
      fontFamily: 'sans', fontSize: 12, fontWeight: 600, letterSpacing: 0.2, color: '#c9a36b', textAlign: 'center',
    }, { id: 'flip-progress', name: 'Year progress', x: 960, y: 964, w: 340, h: 46, z: 2, anim: { type: 'fade', duration: 900, delay: 550 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 10. Ambient                                                         */
/* ------------------------------------------------------------------ */

const ambient = preset(
  'ambient',
  'Ambient',
  'Ambient',
  'Slow aurora light behind a soft, floating word clock and one warm highlight.',
  '#ffe1ab',
  bg({
    type: 'animated',
    color: '#070716',
    animated: { kind: 'aurora', speed: 0.6, color1: '#2a1a6b', color2: '#0e6e6f', color3: '#b83280' },
    overlay: { enabled: true, color: '#060616', opacity: 0.28 },
    vignette: 0.34,
    noise: 0.06,
  }),
  [
    el('shape', { shape: 'glow', strokeWidth: 0, strokeColor: '#ffffff' }, {
      fill: '#ff9ecb', color: '#ff9ecb',
    }, { id: 'ambient-halo', name: 'Halo', x: 960, y: 500, w: 980, h: 560, z: 1, opacity: 0.2, anim: { type: 'breathe', duration: 7000, delay: 0, loop: true } }),
    el('timezone-label', { timezone: 'local', format: 'city', showOffset: true }, {
      fontFamily: 'sans', fontSize: 15, fontWeight: 600, letterSpacing: 0.34, textTransform: 'uppercase', color: 'rgba(255,255,255,0.6)', textAlign: 'center',
    }, { id: 'ambient-tz', name: 'Timezone', x: 960, y: 336, w: 480, h: 30, z: 2, anim: { type: 'fade', duration: 1200, delay: 100 } }),
    el('word-clock', {
      language: 'en', display: 'phrase', timezone: 'local', showPeriod: true, highlightColor: '#ffe1ab', inactiveColor: 'rgba(255,255,255,0.3)', mode: 'inherit', uppercase: false,
    }, {
      fontFamily: 'sans', fontSize: 84, fontWeight: 300, letterSpacing: 0.005, lineHeight: 1.2, color: 'rgba(255,255,255,0.88)', textAlign: 'center',
      shadow: shadow({ x: 0, y: 12, blur: 40, color: 'rgba(8,6,30,0.55)' }),
    }, { id: 'ambient-words', name: 'Word clock', x: 960, y: 496, w: 1340, h: 290, z: 3, anim: { type: 'float', duration: 7000, delay: 0, loop: true, intensity: 12 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'gradient' }, {
      fill: 'rgba(255,255,255,0.5)', color: 'rgba(255,255,255,0.5)',
    }, { id: 'ambient-rule', name: 'Soft rule', x: 960, y: 662, w: 170, h: 2, z: 2, anim: { type: 'fade', duration: 1200, delay: 250 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 26, fontWeight: 400, letterSpacing: 0.3, textTransform: 'uppercase', color: 'rgba(255,255,255,0.74)', textAlign: 'center',
    }, { id: 'ambient-date', name: 'Date', x: 960, y: 714, w: 820, h: 42, z: 2, anim: { type: 'fade', duration: 1200, delay: 350 } }),
    el('text', { text: 'Breathe' }, {
      fontFamily: 'sans', fontSize: 13, fontWeight: 600, letterSpacing: 0.62, textTransform: 'uppercase', color: 'rgba(255,255,255,0.46)', textAlign: 'center',
    }, { id: 'ambient-breathe', name: 'Footer', x: 960, y: 954, w: 320, h: 24, z: 2, anim: { type: 'fade', duration: 1200, delay: 600 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 11. OLED                                                            */
/* ------------------------------------------------------------------ */

const oled = preset(
  'oled',
  'OLED',
  'OLED',
  'True black for always-on displays: a dim letter-grid word clock with one warm highlight.',
  '#e8c79a',
  bg({
    type: 'solid',
    color: '#000000',
    noise: 0,
    vignette: 0,
    scanlines: 0,
  }),
  [
    el('text', { text: 'ALWAYS ON · OLED' }, {
      fontFamily: 'sans', fontSize: 12, fontWeight: 600, letterSpacing: 0.5, textTransform: 'uppercase', color: '#343434', textAlign: 'center',
    }, { id: 'oled-top', name: 'Label', x: 960, y: 134, w: 360, h: 22, z: 2, anim: { type: 'fade', duration: 1600, delay: 100 } }),
    el('word-clock', {
      language: 'en', display: 'grid', timezone: 'local', showPeriod: true, highlightColor: '#e8c79a', inactiveColor: '#1d1d1d', mode: 'inherit', uppercase: true,
    }, {
      fontFamily: 'mono', fontSize: 68, fontWeight: 500, letterSpacing: 0.06, lineHeight: 1.0, color: '#1d1d1d', textAlign: 'center',
      glow: glow('#e8c79a', 14, 0.35),
    }, { id: 'oled-grid', name: 'Letter grid', x: 960, y: 500, w: 800, h: 640, z: 3, anim: { type: 'fade', duration: 1800, delay: 0 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 18, fontWeight: 500, letterSpacing: 0.34, textTransform: 'uppercase', color: '#5c5c5c', textAlign: 'center',
    }, { id: 'oled-date', name: 'Date', x: 960, y: 886, w: 620, h: 32, z: 2, anim: { type: 'fade', duration: 1800, delay: 400 } }),
    el('progress', { shape: 'linear', metric: 'day', thickness: 2, trackColor: '#141414', cap: 'round', showLabel: false }, {
      fontFamily: 'sans', fontSize: 12, color: '#8a6d46', textAlign: 'center',
    }, { id: 'oled-progress', name: 'Day progress', x: 960, y: 932, w: 180, h: 24, z: 2, anim: { type: 'fade', duration: 1800, delay: 600 } }),
  ]
);

/* ------------------------------------------------------------------ */
/* 12. Minimalist White                                                */
/* ------------------------------------------------------------------ */

const minimalistWhite = preset(
  'minimalist-white',
  'Minimalist White',
  'Minimalist White',
  'Bright paper white, a slim black analog dial and a left editorial stack of day, date and progress.',
  '#111111',
  bg({
    type: 'gradient',
    gradient: grad(150, [['#fcfbf9', 0], ['#f1efea', 1]]),
    noise: 0.03,
    vignette: 0.05,
  }),
  [
    el('text', { text: 'TIME, SIMPLIFIED.' }, {
      fontFamily: 'sans', fontSize: 15, fontWeight: 700, letterSpacing: 0.3, textTransform: 'uppercase', color: '#111111', textAlign: 'left',
    }, { id: 'white-kicker', name: 'Kicker', x: 390, y: 262, w: 500, h: 26, z: 2, anim: { type: 'fade', duration: 900, delay: 0 } }),
    el('date', { part: 'weekday', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 82, fontWeight: 700, letterSpacing: -0.03, textTransform: 'none', color: '#0d0d0d', textAlign: 'left',
    }, { id: 'white-weekday', name: 'Weekday', x: 480, y: 374, w: 680, h: 104, z: 2, anim: { type: 'fade', duration: 1000, delay: 100 } }),
    el('date', { part: 'full', format: 'long', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 26, fontWeight: 500, letterSpacing: 0.03, textTransform: 'none', color: 'rgba(13,13,13,0.66)', textAlign: 'left',
    }, { id: 'white-date', name: 'Date', x: 480, y: 454, w: 680, h: 38, z: 2, anim: { type: 'fade', duration: 1000, delay: 200 } }),
    el('divider', { orientation: 'horizontal', thickness: 2, style: 'solid' }, {
      fill: '#0d0d0d', color: '#0d0d0d',
    }, { id: 'white-rule', name: 'Rule', x: 420, y: 516, w: 560, h: 2, z: 2, anim: { type: 'fade', duration: 1000, delay: 300 } }),
    el('progress', { shape: 'linear', metric: 'day', thickness: 3, trackColor: 'rgba(13,13,13,0.1)', cap: 'round', showLabel: true, labelColor: '#111111', labelSize: 14 }, {
      fontFamily: 'sans', fontSize: 14, fontWeight: 600, letterSpacing: 0.06, color: '#111111', textAlign: 'left',
    }, { id: 'white-progress', name: 'Day progress', x: 420, y: 570, w: 560, h: 48, z: 2, anim: { type: 'fade', duration: 1000, delay: 400 } }),
    el('date', { part: 'week-number', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 16, fontWeight: 700, letterSpacing: 0.16, textTransform: 'uppercase', color: 'rgba(13,13,13,0.56)', textAlign: 'left',
    }, { id: 'white-week', name: 'Week number', x: 230, y: 642, w: 180, h: 26, z: 2, anim: { type: 'fade', duration: 1000, delay: 500 } }),
    el('date', { part: 'day-of-year', locale: 'en-US', timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 16, fontWeight: 700, letterSpacing: 0.16, textTransform: 'uppercase', color: 'rgba(13,13,13,0.56)', textAlign: 'left',
    }, { id: 'white-doy', name: 'Day of year', x: 470, y: 642, w: 260, h: 26, z: 2, anim: { type: 'fade', duration: 1000, delay: 550 } }),
    el('analog-clock', {
      timezone: 'local', dialColor: '#fbfaf8', borderWidth: 1.5, borderColor: '#111111', ticks: 'hour', tickColor: '#111111',
      numerals: 'arabic', numeralColor: '#111111', numeralSize: 12,
      hourHand: 'baton', minuteHand: 'baton', secondHand: 'needle',
      hourColor: '#111111', minuteColor: '#111111', secondColor: '#e0342b', pivotColor: '#111111',
      secondMode: 'smooth', direction: 'cw', shadow: false,
    }, {
      fontFamily: 'sans', fontSize: 40, color: '#111111', textAlign: 'center',
      shadow: shadow({ x: 0, y: 26, blur: 50, color: 'rgba(40,34,24,0.14)' }),
    }, { id: 'white-dial', name: 'Dial', x: 1210, y: 520, w: 620, h: 620, z: 3, anim: { type: 'scale', duration: 1200, delay: 100 } }),
    el('timezone-label', { timezone: 'local', format: 'city', showOffset: true }, {
      fontFamily: 'sans', fontSize: 14, fontWeight: 700, letterSpacing: 0.28, textTransform: 'uppercase', color: '#111111', textAlign: 'right',
    }, { id: 'white-tz', name: 'Timezone', x: 1630, y: 128, w: 320, h: 26, z: 2, anim: { type: 'fade', duration: 900, delay: 300 } }),
    el('utc-offset', { timezone: 'local' }, {
      fontFamily: 'sans', fontSize: 13, fontWeight: 600, letterSpacing: 0.2, textTransform: 'uppercase', color: 'rgba(13,13,13,0.5)', textAlign: 'left',
    }, { id: 'white-utc', name: 'UTC offset', x: 250, y: 1004, w: 220, h: 24, z: 2, anim: { type: 'fade', duration: 900, delay: 600 } }),
    el('text', { text: 'ANALOG · 01' }, {
      fontFamily: 'sans', fontSize: 13, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase', color: 'rgba(13,13,13,0.45)', textAlign: 'right',
    }, { id: 'white-note', name: 'Note', x: 1640, y: 1004, w: 300, h: 24, z: 2, anim: { type: 'fade', duration: 900, delay: 600 } }),
  ]
);

const BUILTIN_PRESETS_RAW: Design[] = [
  minimal,
  midnight,
  studio,
  luxury,
  retro,
  terminal,
  futuristic,
  analogClassic,
  flipStudio,
  ambient,
  oled,
  minimalistWhite,
];

/** Built-in presets ship with real layout rules for wide, square and portrait. */
export const BUILTIN_PRESETS: Design[] = BUILTIN_PRESETS_RAW.map(applyBuiltinLayoutRules);
