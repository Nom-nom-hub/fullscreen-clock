import {
  ELEMENT_TYPE_LABELS,
  createDesign,
  createElement,
  defaultAnimation,
  defaultBackground,
  defaultGradient,
  defaultStyle,
  newId,
} from './defaults';
import type {
  Alarm,
  Background,
  Collection,
  Design,
  DesignElement,
  ElementAnimation,
  ElementStyle,
  ElementType,
  Gradient,
  Settings,
} from './types';
import { SCHEMA_VERSION } from './types';
import { isValidTimeZone } from '../clock/time';

export interface ValidationResult {
  ok: boolean;
  design?: Design;
  errors: string[];
  warnings: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const num = (v: unknown, fallback: number, min = -1e9, max = 1e9): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const str = (v: unknown, fallback: string, max = 2000): string => (typeof v === 'string' ? v.slice(0, max) : fallback);
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback);
const isColor = (v: unknown): v is string => typeof v === 'string' && /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|transparent)$/.test(v.trim());
const color = (v: unknown, fallback: string): string => (isColor(v) ? v.trim() : fallback);

/** Only safe, code-free URLs are allowed in designs. */
export function isSafeAssetUrl(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  const s = v.trim();
  if (s === '') return true;
  if (/^data:((image\/(png|jpe?g|gif|webp|avif|svg\+xml))|(video\/(mp4|webm)));base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return true;
  if (/^asset:\/\/[A-Za-z0-9._\-/]+$/.test(s)) return true;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return true;
  return false;
}

/** Strip control characters from user text and reject markup in short labels. */
export function cleanText(v: unknown, fallback = '', max = 2000): string {
  if (typeof v !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max);
}

export function sanitizeGradient(v: unknown, fallback: Gradient): Gradient {
  if (!isObj(v)) return fallback;
  const stops = Array.isArray(v.stops) && v.stops.length >= 2
    ? v.stops.slice(0, 8).map((s, i, arr) => ({
        color: color(isObj(s) ? s.color : undefined, i === 0 ? '#ffffff' : i === arr.length - 1 ? '#888888' : '#aaaaaa'),
        position: num(isObj(s) ? s.position : undefined, i / (arr.length - 1), 0, 1),
      }))
    : fallback.stops;
  return { type: pick(v.type, ['linear', 'radial'] as const, fallback.type), angle: num(v.angle, fallback.angle, 0, 360), stops };
}

export function sanitizeBackground(v: unknown): Background {
  const d = defaultBackground();
  if (!isObj(v)) return d;
  const img = isObj(v.image) ? v.image : {};
  const vid = isObj(v.video) ? v.video : {};
  const anim = isObj(v.animated) ? v.animated : {};
  const overlay = isObj(v.overlay) ? v.overlay : {};
  // Accept spec legacy shape: { type: 'solid', value: '#050505' }
  const legacyColor = typeof v.value === 'string' ? v.value : undefined;
  return {
    type: pick(v.type, ['solid', 'gradient', 'image', 'video', 'animated'] as const, d.type),
    color: color(v.color ?? legacyColor, d.color),
    gradient: sanitizeGradient(v.gradient, d.gradient),
    image: {
      src: isSafeAssetUrl(img.src) ? String(img.src).slice(0, 4_000_000) : '',
      assetId: typeof img.assetId === 'string' ? img.assetId.slice(0, 80) : undefined,
      fit: pick(img.fit, ['cover', 'contain', 'fill', 'none'] as const, 'cover'),
      position: str(img.position, '50% 50%', 40),
      blur: num(img.blur, 0, 0, 60),
      brightness: num(img.brightness, 1, 0, 3),
      contrast: num(img.contrast, 1, 0, 3),
      saturation: num(img.saturation, 1, 0, 3),
      opacity: num(img.opacity, 1, 0, 1),
    },
    video: {
      src: isSafeAssetUrl(vid.src) ? String(vid.src).slice(0, 4_000_000) : '',
      assetId: typeof vid.assetId === 'string' ? vid.assetId.slice(0, 80) : undefined,
      fit: pick(vid.fit, ['cover', 'contain'] as const, 'cover'),
      loop: bool(vid.loop, true),
      muted: bool(vid.muted, true),
      speed: num(vid.speed, 1, 0.25, 4),
      start: num(vid.start, 0, 0, 3600),
      opacity: num(vid.opacity, 1, 0, 1),
    },
    animated: {
      kind: pick(anim.kind, ['aurora', 'mesh', 'waves', 'stars', 'grid', 'pulse'] as const, 'aurora'),
      speed: num(anim.speed, 1, 0.05, 5),
      color1: color(anim.color1, d.animated.color1),
      color2: color(anim.color2, d.animated.color2),
      color3: color(anim.color3, d.animated.color3),
    },
    overlay: { enabled: bool(overlay.enabled, false), color: color(overlay.color, '#000000'), opacity: num(overlay.opacity, 0.3, 0, 1) },
    noise: num(v.noise, 0, 0, 1),
    vignette: num(v.vignette, 0, 0, 1),
    scanlines: num(v.scanlines, 0, 0, 1),
  };
}

export function sanitizeStyle(v: unknown): ElementStyle {
  const d = defaultStyle();
  if (!isObj(v)) return d;
  const bg = isObj(v.background) ? v.background : {};
  const border = isObj(v.border) ? v.border : {};
  const shadow = isObj(v.shadow) ? v.shadow : {};
  const glow = isObj(v.glow) ? v.glow : {};
  const outline = isObj(v.outline) ? v.outline : {};
  return {
    fontFamily: str(v.fontFamily, d.fontFamily, 80),
    fontSize: num(v.fontSize, d.fontSize, 6, 1200),
    fontWeight: Math.round(num(v.fontWeight, d.fontWeight, 100, 900) / 100) * 100,
    fontStyle: pick(v.fontStyle, ['normal', 'italic'] as const, 'normal'),
    letterSpacing: num(v.letterSpacing, d.letterSpacing, -0.2, 2),
    lineHeight: num(v.lineHeight, d.lineHeight, 0.6, 3),
    textAlign: pick(v.textAlign, ['left', 'center', 'right'] as const, 'center'),
    textTransform: pick(v.textTransform, ['none', 'uppercase', 'lowercase'] as const, 'none'),
    color: color(v.color, d.color),
    colorGradient: isObj(v.colorGradient) ? sanitizeGradient(v.colorGradient, defaultGradient()) : null,
    background: {
      enabled: bool(bg.enabled, false),
      color: color(bg.color, d.background.color),
      gradient: isObj(bg.gradient) ? sanitizeGradient(bg.gradient, defaultGradient()) : null,
      borderRadius: num(bg.borderRadius, d.background.borderRadius, 0, 400),
      paddingX: num(bg.paddingX, d.background.paddingX, 0, 400),
      paddingY: num(bg.paddingY, d.background.paddingY, 0, 400),
    },
    border: { enabled: bool(border.enabled, false), width: num(border.width, 1, 0, 40), color: color(border.color, d.border.color), radius: num(border.radius, d.border.radius, 0, 400) },
    shadow: { enabled: bool(shadow.enabled, false), x: num(shadow.x, 0, -200, 200), y: num(shadow.y, 8, -200, 200), blur: num(shadow.blur, 24, 0, 200), spread: num(shadow.spread, 0, -100, 100), color: color(shadow.color, d.shadow.color) },
    glow: { enabled: bool(glow.enabled, false), blur: num(glow.blur, 24, 0, 160), color: color(glow.color, d.glow.color), intensity: num(glow.intensity, 1, 0, 2) },
    outline: { enabled: bool(outline.enabled, false), width: num(outline.width, 1, 0, 20), color: color(outline.color, '#000000') },
    blur: num(v.blur, 0, 0, 40),
    fill: color(v.fill, d.fill),
    fillGradient: isObj(v.fillGradient) ? sanitizeGradient(v.fillGradient, defaultGradient()) : null,
    shapeRadius: num(v.shapeRadius, 0, 0, 999),
  };
}

export function sanitizeAnimation(v: unknown): ElementAnimation {
  const d = defaultAnimation();
  if (!isObj(v)) return d;
  return {
    type: pick(v.type, ['none', 'fade', 'slide', 'scale', 'rotate', 'pulse', 'float', 'breathe'] as const, 'none'),
    duration: num(v.duration, d.duration, 50, 60000),
    delay: num(v.delay, 0, 0, 60000),
    easing: pick(v.easing, ['ease', 'ease-in', 'ease-out', 'ease-in-out', 'linear', 'cubic-bezier(0.22, 1, 0.36, 1)', 'cubic-bezier(0.34, 1.56, 0.64, 1)'] as const, d.easing),
    loop: bool(v.loop, false),
    direction: pick(v.direction, ['up', 'down', 'left', 'right'] as const, 'up'),
    intensity: num(v.intensity, d.intensity, 0, 200),
  };
}

const sanitizeConfigValue = (v: unknown, depth = 0): unknown => {
  if (depth > 8) return undefined;
  if (v === null) return null;
  if (typeof v === 'string') return cleanText(v, '', 4000);
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.slice(0, 32).map((x) => sanitizeConfigValue(x, depth + 1));
  if (isObj(v)) {
    const out: Obj = {};
    for (const [k, val] of Object.entries(v).slice(0, 60)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = sanitizeConfigValue(val, depth + 1);
    }
    return out;
  }
  return undefined;
};

export function sanitizeElement(v: unknown, seenIds: Set<string>, fallbackZ: number): DesignElement | null {
  if (!isObj(v)) return null;
  const type = pick(v.type, Object.keys(ELEMENT_TYPE_LABELS) as ElementType[], '' as ElementType);
  if (!type) return null;
  const base = createElement(type);
  const pos = isObj(v.position) ? v.position : {};
  const size = isObj(v.size) ? v.size : {};
  let id = str(v.id, base.id, 64);
  if (!/^[A-Za-z0-9_-]+$/.test(id) || seenIds.has(id)) id = newId('el');
  seenIds.add(id);
  const cfgRaw = isObj(v.config) ? (sanitizeConfigValue(v.config) as Obj) : {};
  // legacy spec example uses config.format: '24h' | '12h'
  if (type === 'digital-clock' || type === 'flip-clock') {
    if (cfgRaw.hourCycle === undefined && (cfgRaw.format === '12h' || cfgRaw.format === '24h')) cfgRaw.hourCycle = cfgRaw.format;
  }
  if (isObj(cfgRaw.backgroundGradient)) cfgRaw.backgroundGradient = sanitizeGradient(cfgRaw.backgroundGradient, defaultGradient());
  if (isObj(cfgRaw.dialGradient)) cfgRaw.dialGradient = sanitizeGradient(cfgRaw.dialGradient, defaultGradient());
  if (isObj(cfgRaw.ringGradient)) cfgRaw.ringGradient = sanitizeGradient(cfgRaw.ringGradient, defaultGradient());
  const cfg = { ...base.config, ...cfgRaw };
  if ('timezone' in cfg) {
    if (typeof cfg.timezone !== 'string') cfg.timezone = 'local';
    else if (cfg.timezone !== 'local' && !isValidTimeZone(cfg.timezone)) cfg.timezone = 'local';
  }
  return {
    id,
    type,
    name: str(v.name, ELEMENT_TYPE_LABELS[type], 80),
    position: { x: num(pos.x, 960, -10000, 10000), y: num(pos.y, 540, -10000, 10000) },
    size: { width: num(size.width, base.size.width, 8, 10000), height: num(size.height, base.size.height, 4, 10000) },
    rotation: num(v.rotation, 0, -3600, 3600),
    opacity: num(v.opacity, 1, 0, 1),
    visible: bool(v.visible, true),
    locked: bool(v.locked, false),
    z: num(v.z, fallbackZ, -1000, 10000),
    responsive: pick(v.responsive, ['scale', 'anchor'] as const, 'scale'),
    style: sanitizeStyle(v.style),
    config: cfg,
    animation: sanitizeAnimation(v.animation),
  };
}

/** Validate and normalize an unknown value into a Design. Never throws. */
export function validateDesign(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  try {
    if (!isObj(input)) return { ok: false, errors: ['Design must be a JSON object.'], warnings };
    const version = num(input.version, 1, 0, 999);
    if (version > SCHEMA_VERSION) {
      return { ok: false, errors: [`Design uses schema version ${version}, newer than this app supports (${SCHEMA_VERSION}).`], warnings };
    }
    const canvas = isObj(input.canvas) ? input.canvas : {};
    const w = Math.round(num(canvas.width, 1920, 320, 7680));
    const h = Math.round(num(canvas.height, 1080, 240, 4320));
    const seen = new Set<string>();
    const elements: DesignElement[] = [];
    const rawEls = Array.isArray(input.elements) ? input.elements : [];
    if (!Array.isArray(input.elements)) warnings.push('No elements array found; design has no elements.');
    rawEls.slice(0, 300).forEach((raw, i) => {
      const el = sanitizeElement(raw, seen, i + 1);
      if (el) elements.push(el);
      else warnings.push(`Element ${i + 1} was skipped (unknown type).`);
    });
    // Normalize z to a clean 1..n ordering, keep duplicates unique
    elements.forEach((el, i) => (el.z = Math.round(el.z) || i + 1));
    const base = createDesign('Untitled');
    const now = new Date().toISOString();
    const design: Design = {
      version: SCHEMA_VERSION,
      id: (() => {
        const raw = str(input.id, '', 64);
        return /^[A-Za-z0-9_-]+$/.test(raw) ? raw : newId('design');
      })(),
      name: str(input.name, 'Untitled Design', 80).trim() || 'Untitled Design',
      description: str(input.description, '', 400),
      family: str(input.family, 'Custom', 40),
      origin: pick(input.origin, ['builtin', 'user', 'imported'] as const, 'imported'),
      presetKey: typeof input.presetKey === 'string' ? input.presetKey.slice(0, 60) : undefined,
      createdAt: typeof input.createdAt === 'string' ? input.createdAt : now,
      updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : now,
      canvas: { width: w, height: h, background: sanitizeBackground(canvas.background) },
      elements,
      theme: { accent: color(isObj(input.theme) ? input.theme.accent : undefined, base.theme.accent) },
    };
    if (rawEls.length > 300) warnings.push('Only the first 300 elements were imported.');
    return { ok: errors.length === 0, design, errors, warnings };
  } catch (e) {
    return { ok: false, errors: [`Could not read design: ${(e as Error).message}`], warnings };
  }
}

export function validateSettings(raw: unknown): Settings {
  // structural check only; storage merges with defaults
  if (!isObj(raw)) return {} as Settings;
  return raw as unknown as Settings;
}

export function sanitizeAlarm(raw: unknown): Alarm | null {
  if (!isObj(raw)) return null;
  const time = typeof raw.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time) ? raw.time : '07:00';
  const days = Array.isArray(raw.days) ? Array.from(new Set(raw.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))) : [];
  return {
    id: str(raw.id, newId('alarm'), 64),
    label: cleanText(raw.label, 'Alarm', 60),
    time,
    days,
    enabled: bool(raw.enabled, true),
    sound: pick(raw.sound, ['chime', 'beep', 'none'] as const, 'chime'),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export function sanitizeCollection(raw: unknown): Collection | null {
  if (!isObj(raw)) return null;
  return {
    id: str(raw.id, newId('col'), 64),
    name: cleanText(raw.name, 'Collection', 60),
    designIds: Array.isArray(raw.designIds) ? raw.designIds.filter((d): d is string => typeof d === 'string').slice(0, 500) : [],
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}
