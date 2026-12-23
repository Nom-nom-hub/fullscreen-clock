/**
 * Responsive layout resolver (1.9.0).
 *
 * A design keeps its original canvas and element positions. Each element may carry one
 * layout rule per aspect class: wide (16:9 and wider), square (4:3, 16:10) and portrait
 * (3:4 and taller). The resolver turns the design into a layout-sized copy for a viewport.
 * Classes without a rule fall back to a uniform contain scale, centered on the viewport.
 */
import type {
  AspectClass,
  Design,
  DesignElement,
  ElementLayout,
  ElementLayoutRule,
  LayoutPinH,
  LayoutPinV,
  LayoutScaleMode,
  SafeAreaConfig,
  SafeAreas,
  ElementStyle,
} from '../schema/types';

export const ASPECT_CLASSES: readonly AspectClass[] = ['wide', 'square', 'portrait'] as const;

export const ASPECT_LABELS: Record<AspectClass, string> = {
  wide: 'Wide',
  square: 'Square-ish',
  portrait: 'Portrait',
};

export const ASPECT_LONG_LABELS: Record<AspectClass, string> = {
  wide: 'Wide · 16:9 and wider',
  square: 'Square-ish · 4:3, 16:10',
  portrait: 'Portrait · 3:4 and taller',
};

/** Preview dimensions used by the Studio shape switch. */
export const PREVIEW_VIEWPORTS: Record<AspectClass, { width: number; height: number }> = {
  wide: { width: 1920, height: 1080 },
  square: { width: 1440, height: 1080 },
  portrait: { width: 1080, height: 1920 },
};

/** Default safe-area insets per class: fractions of viewport width and height. */
export const DEFAULT_SAFE_AREAS: Record<AspectClass, SafeAreaConfig> = {
  wide: { x: 0.04, y: 0.05 },
  square: { x: 0.05, y: 0.05 },
  portrait: { x: 0.055, y: 0.045 },
};

export interface LayoutViewport {
  width: number;
  height: number;
}

export interface SafeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const WIDE_MIN = 16 / 9 - 1e-6;
const PORTRAIT_MAX = 3 / 4 + 1e-6;

/** Classify a viewport by its width / height ratio. */
export function aspectClassFor(width: number, height: number): AspectClass {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 'wide';
  const ratio = width / height;
  if (ratio <= PORTRAIT_MAX) return 'portrait';
  if (ratio >= WIDE_MIN) return 'wide';
  return 'square';
}

/**
 * Normalize any viewport to layout units at about 1080 short-side pixels.
 * The layout keeps the real aspect ratio, so one rule set works on 4K and 1080p alike.
 */
export function canonicalViewport(width: number, height: number): LayoutViewport {
  const w = Number.isFinite(width) && width > 0 ? width : 1920;
  const h = Number.isFinite(height) && height > 0 ? height : 1080;
  const ratio = w / h;
  if (ratio >= 1) return { width: Math.max(1, Math.round(1080 * ratio)), height: 1080 };
  return { width: 1080, height: Math.max(1, Math.round(1080 / ratio)) };
}

/** Default safe-area guide/inset for a class, with optional per-design overrides. */
export function safeAreaForClass(cls: AspectClass, safeAreas?: SafeAreas): SafeAreaConfig {
  const fallback = DEFAULT_SAFE_AREAS[cls];
  const custom = safeAreas?.[cls];
  if (!custom) return { ...fallback };
  return {
    x: clamp(custom.x, 0, 0.25),
    y: clamp(custom.y, 0, 0.25),
  };
}

export function safeRectFor(width: number, height: number, cls: AspectClass, safeAreas?: SafeAreas): SafeRect {
  const inset = safeAreaForClass(cls, safeAreas);
  const x = Math.round(width * inset.x * 100) / 100;
  const y = Math.round(height * inset.y * 100) / 100;
  return { x, y, width: Math.max(0, width - x * 2), height: Math.max(0, height - y * 2) };
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const PIN_H: readonly LayoutPinH[] = ['left', 'center', 'right'];
const PIN_V: readonly LayoutPinV[] = ['top', 'middle', 'bottom'];
const SCALE_MODES: readonly LayoutScaleMode[] = ['width', 'height', 'shortest'];

/** Derive sensible default pins from the element geometry on the design canvas. */
export function defaultRuleForGeometry(el: Pick<DesignElement, 'position' | 'size'>, canvas: { width: number; height: number }): ElementLayoutRule {
  const cw = Math.max(1, canvas.width);
  const ch = Math.max(1, canvas.height);
  const dx = Math.abs(el.position.x - cw / 2);
  const dy = Math.abs(el.position.y - ch / 2);
  const pinH: LayoutPinH = dx <= cw * 0.04 ? 'center' : el.position.x < cw / 2 ? 'left' : 'right';
  const pinV: LayoutPinV = dy <= ch * 0.04 ? 'middle' : el.position.y < ch / 2 ? 'top' : 'bottom';
  return { pinH, pinV, scaleMode: 'shortest', scale: 1, minWidth: null, maxWidth: null, minHeight: null, maxHeight: null, hide: false, safe: true };
}

function sanitizeRule(v: unknown, geom: ElementLayoutRule): ElementLayoutRule | undefined {
  if (!isObj(v)) return undefined;
  let validKeys = 0;
  const rule: ElementLayoutRule = { ...geom };
  if (typeof v.pinH === 'string' && (PIN_H as readonly string[]).includes(v.pinH)) {
    rule.pinH = v.pinH as LayoutPinH;
    validKeys++;
  }
  if (typeof v.pinV === 'string' && (PIN_V as readonly string[]).includes(v.pinV)) {
    rule.pinV = v.pinV as LayoutPinV;
    validKeys++;
  }
  if (typeof v.scaleMode === 'string' && (SCALE_MODES as readonly string[]).includes(v.scaleMode)) {
    rule.scaleMode = v.scaleMode as LayoutScaleMode;
    validKeys++;
  }
  if (isNum(v.scale)) {
    rule.scale = Math.round(clamp(v.scale, 0.25, 3) * 100) / 100;
    validKeys++;
  }
  const limit = (value: unknown, min: number, max: number): number | null | undefined => {
    if (value === null) return null;
    if (isNum(value)) return Math.round(clamp(value, min, max) * 10) / 10;
    return undefined;
  };
  const minW = limit(v.minWidth, 8, 10000);
  const maxW = limit(v.maxWidth, 8, 10000);
  const minH = limit(v.minHeight, 4, 10000);
  const maxH = limit(v.maxHeight, 4, 10000);
  if (minW !== undefined) {
    rule.minWidth = minW;
    validKeys++;
  }
  if (maxW !== undefined) {
    rule.maxWidth = maxW;
    validKeys++;
  }
  if (minH !== undefined) {
    rule.minHeight = minH;
    validKeys++;
  }
  if (maxH !== undefined) {
    rule.maxHeight = maxH;
    validKeys++;
  }
  if (typeof v.hide === 'boolean') {
    rule.hide = v.hide;
    validKeys++;
  }
  if (typeof v.safe === 'boolean') {
    rule.safe = v.safe;
    validKeys++;
  }
  if (validKeys === 0) return undefined;
  // Invalid or inverted limits fall back cleanly.
  if (rule.minWidth != null && rule.maxWidth != null && rule.maxWidth < rule.minWidth) rule.maxWidth = rule.minWidth;
  if (rule.minHeight != null && rule.maxHeight != null && rule.maxHeight < rule.minHeight) rule.maxHeight = rule.minHeight;
  return rule;
}

/** Sanitize unknown per-class layout data. Bad class rules are dropped so that class falls back. */
export function sanitizeElementLayout(
  v: unknown,
  el: Pick<DesignElement, 'position' | 'size'>,
  canvas: { width: number; height: number } = { width: 1920, height: 1080 }
): ElementLayout | undefined {
  if (!isObj(v)) return undefined;
  const geom = defaultRuleForGeometry(el, canvas);
  const out: ElementLayout = {};
  let any = false;
  for (const cls of ASPECT_CLASSES) {
    if (!(cls in v)) continue;
    const rule = sanitizeRule(v[cls], geom);
    if (rule) {
      out[cls] = rule;
      any = true;
    }
  }
  return any ? out : undefined;
}

/** Sanitize safe-area overrides per class. Unknown keys are ignored. */
export function sanitizeSafeAreas(v: unknown): SafeAreas | undefined {
  if (!isObj(v)) return undefined;
  const out: SafeAreas = {};
  let any = false;
  for (const cls of ASPECT_CLASSES) {
    if (!(cls in v)) continue;
    const raw = v[cls];
    if (!isObj(raw)) continue;
    const x = raw.x;
    const y = raw.y;
    if (!isNum(x) && !isNum(y)) continue;
    out[cls] = {
      x: isNum(x) ? clamp(x, 0, 0.25) : DEFAULT_SAFE_AREAS[cls].x,
      y: isNum(y) ? clamp(y, 0, 0.25) : DEFAULT_SAFE_AREAS[cls].y,
    };
    any = true;
  }
  return any ? out : undefined;
}

/** Scale style metrics and the px-based element config keys for a resolved element. */
function scaleStyle(style: ElementStyle, s: number): ElementStyle {
  const m = (n: number) => Math.round(n * s * 100) / 100;
  return {
    ...style,
    // Captions stay readable on portrait screens instead of shrinking to tiny type.
    fontSize: Math.max(9, m(style.fontSize)),
    background: {
      ...style.background,
      borderRadius: m(style.background.borderRadius),
      paddingX: m(style.background.paddingX),
      paddingY: m(style.background.paddingY),
    },
    border: { ...style.border, width: m(style.border.width), radius: m(style.border.radius) },
    shadow: { ...style.shadow, x: m(style.shadow.x), y: m(style.shadow.y), blur: m(style.shadow.blur), spread: m(style.shadow.spread) },
    glow: { ...style.glow, blur: m(style.glow.blur) },
    outline: { ...style.outline, width: m(style.outline.width) },
    blur: m(style.blur),
    shapeRadius: m(style.shapeRadius),
  };
}

const PX_CONFIG: Partial<Record<DesignElement['type'], string[]>> = {
  'binary-clock': ['dotSize', 'gap'],
  progress: ['thickness', 'labelSize'],
  divider: ['thickness'],
  'flip-clock': ['gap'],
  shape: ['strokeWidth'],
  weather: [],
};

function scaleConfig(type: DesignElement['type'], config: Record<string, unknown>, s: number): Record<string, unknown> {
  const keys = PX_CONFIG[type];
  if (!keys || keys.length === 0) return config;
  const out = { ...config };
  for (const key of keys) {
    if (isNum(out[key])) {
      const min = key === 'labelSize' ? 9 : 0;
      out[key] = Math.max(min, Math.round(out[key] * s * 100) / 100);
    }
  }
  return out;
}

function placeElement(el: DesignElement, canvas: { width: number; height: number }, scale: number, x: number, y: number, width: number, height: number): DesignElement {
  void canvas;
  return {
    ...el,
    position: { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 },
    size: { width: Math.max(1, Math.round(width * 100) / 100), height: Math.max(1, Math.round(height * 100) / 100) },
    style: scaleStyle(el.style, scale),
    config: scaleConfig(el.type, el.config, scale),
  };
}

export interface ResolveOptions {
  /** Force an aspect class (used by the Studio preview when the frame is a sample shape). */
  classOverride?: AspectClass;
}

/**
 * Resolve one design into viewport-sized layout geometry. The source design is never changed.
 * Missing rules use uniform contain scaling centered on the viewport; explicit rules honour
 * pin, scale mode, size limits, hide and safe-area settings.
 */
export function resolveResponsiveDesign(design: Design, viewport: LayoutViewport, opts: ResolveOptions = {}): Design {
  const cw = Math.max(1, design.canvas.width);
  const ch = Math.max(1, design.canvas.height);
  const W = Math.max(1, Math.round(viewport.width));
  const H = Math.max(1, Math.round(viewport.height));
  const cls = opts.classOverride ?? aspectClassFor(W, H);
  const sw = W / cw;
  const sh = H / ch;
  const fallbackScale = Math.min(sw, sh);
  const safe = safeRectFor(W, H, cls, design.canvas.safeAreas);
  const safeCx = safe.x + safe.width / 2;
  const safeCy = safe.y + safe.height / 2;

  const elements = design.elements.map((el) => {
    const rule = el.layout?.[cls];
    if (!rule) {
      // Fallback: uniform scale and center the whole design; never stretch.
      const x = W / 2 + (el.position.x - cw / 2) * fallbackScale;
      const y = H / 2 + (el.position.y - ch / 2) * fallbackScale;
      const w = el.size.width * fallbackScale;
      const h = el.size.height * fallbackScale;
      return placeElement(el, design.canvas, fallbackScale, x, y, w, h);
    }
    if (rule.hide) return { ...el, visible: false };

    const baseScale = rule.scaleMode === 'width' ? sw : rule.scaleMode === 'height' ? sh : fallbackScale;
    const s = baseScale * (isNum(rule.scale) ? rule.scale : 1);
    let w = el.size.width * s;
    let h = el.size.height * s;
    if (rule.minWidth != null) w = Math.max(w, rule.minWidth);
    if (rule.maxWidth != null) w = Math.min(w, rule.maxWidth);
    if (rule.minHeight != null) h = Math.max(h, rule.minHeight);
    if (rule.maxHeight != null) h = Math.min(h, rule.maxHeight);

    const leftMargin = el.position.x - el.size.width / 2;
    const rightMargin = cw - (el.position.x + el.size.width / 2);
    const topMargin = el.position.y - el.size.height / 2;
    const bottomMargin = ch - (el.position.y + el.size.height / 2);

    let x: number;
    if (rule.pinH === 'left') x = leftMargin * sw + w / 2;
    else if (rule.pinH === 'right') x = W - rightMargin * sw - w / 2;
    else x = W / 2 + (el.position.x - cw / 2) * s;

    let y: number;
    if (rule.pinV === 'top') y = topMargin * sh + h / 2;
    else if (rule.pinV === 'bottom') y = H - bottomMargin * sh - h / 2;
    else y = H / 2 + (el.position.y - ch / 2) * s;

    if (rule.safe !== false) {
      x = w >= safe.width ? safeCx : clamp(x, safe.x + w / 2, safe.x + safe.width - w / 2);
      y = h >= safe.height ? safeCy : clamp(y, safe.y + h / 2, safe.y + safe.height - h / 2);
    }
    return placeElement(el, design.canvas, s, x, y, w, h);
  });

  return {
    ...design,
    canvas: { ...design.canvas, width: W, height: H },
    elements,
  };
}

/** Bounding box of an element in layout coordinates (rotation ignored, as in the editor overlay). */
export function elementBox(el: Pick<DesignElement, 'position' | 'size'>): { left: number; top: number; width: number; height: number; right: number; bottom: number } {
  const left = el.position.x - el.size.width / 2;
  const top = el.position.y - el.size.height / 2;
  return { left, top, width: el.size.width, height: el.size.height, right: left + el.size.width, bottom: top + el.size.height };
}
