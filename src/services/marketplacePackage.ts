/**
 * "Prepare for marketplace": builds a design submission in the existing
 * `marketplace/submissions/designs/<id>.json` layout, generates a preview PNG,
 * and validates the package with the same rules as marketplace/scripts/lib.mjs.
 */
import officialCatalog from '../../marketplace/catalog.json';
import type { Design } from '../schema/types';
import { normalizeHex } from '../components/color';

export const MARKETPLACE_MAX_FILE_BYTES = 400_000;
export const MARKETPLACE_ID_RE = /^[a-z0-9][a-z0-9-]{2,47}$/;
export const MARKETPLACE_SEMVER_RE = /^\d+\.\d+\.\d+$/;
const ELEMENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SHADER_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const COMPONENT_ID_RE = /^cmp-[a-z0-9][a-z0-9-]{1,40}$/;
export const BUILTIN_DESIGN_NAMES = [
  'Minimal', 'Midnight', 'Studio', 'Luxury', 'Retro', 'Terminal', 'Futuristic', 'Analog Classic',
  'Flip Studio', 'Ambient', 'OLED', 'Minimalist White',
];
const ELEMENT_TYPES = new Set([
  'digital-clock', 'analog-clock', 'flip-clock', 'binary-clock', 'word-clock', 'date', 'timezone-label', 'city-label',
  'utc-offset', 'timezone-clock', 'progress', 'stopwatch', 'countdown', 'pomodoro', 'weather', 'text', 'divider', 'shape',
  'svg', 'widget', 'audio-viz', 'component',
]);
const BACKGROUND_TYPES = new Set(['solid', 'gradient', 'image', 'video', 'animated', 'shader']);
const SHADER_PRESETS = new Set(['aurora', 'plasma', 'waves', 'ripple', 'nebula', 'custom']);
const ANIMATION_TYPES = new Set([
  'none', 'fade', 'slide', 'scale', 'rotate', 'pulse', 'float', 'breathe', 'blur-in', 'flip-x', 'flip-y', 'wipe', 'reveal',
  'spring', 'zoom', 'glitch',
]);
const TRANSITION_TYPES = new Set(['none', 'crossfade', 'slide', 'zoom', 'blur', 'wipe', 'flip', 'glitch']);
const TIMELINE_PROPS = new Set(['x', 'y', 'scale', 'rotation', 'opacity']);
const WIDGETS = new Set(['moon-phase', 'sun-arc', 'calendar-month']);
const AUDIO_MODES = new Set(['bars', 'wave', 'ring', 'pulse']);
const EFFECT_PRESETS = new Set(['none', 'chromatic', 'glitch', 'vhs', 'bloom', 'pixel']);
const LAYOUT_CLASSES = new Set(['wide', 'square', 'portrait']);
const LAYOUT_PIN_H = new Set(['left', 'center', 'right']);
const LAYOUT_PIN_V = new Set(['top', 'middle', 'bottom']);
const LAYOUT_SCALE_MODES = new Set(['shortest', 'width', 'height']);
const TEXT_FORBIDDEN: { re: RegExp; msg: string }[] = [
  { re: /<\s*script/i, msg: 'must not contain <script>' },
  { re: /<\s*\/\s*script/i, msg: 'must not contain </script>' },
  { re: /javascript\s*:/i, msg: 'must not contain javascript: URLs' },
  { re: /data\s*:\s*text\/html/i, msg: 'must not contain data:text/html URLs' },
  { re: /vbscript\s*:/i, msg: 'must not contain vbscript: URLs' },
  {
    re: /\bon(?:abort|afterprint|animation(?:end|iteration|start)|auxclick|before(?:print|unload)|blur|cancel|canplay\w*|change|click|close|contextmenu|copy|cut|dblclick|drag\w*|drop|error|focus|hashchange|input|invalid|key\w*|load\w*|message|mouse\w*|paste|pause|play|pointer\w*|reset|resize|scroll|select|submit|toggle|touch\w*|transition\w*|unload|wheel)\s*=/i,
    msg: 'must not contain inline event handler attributes (on...=)',
  },
];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const isStrArray = (v: unknown, maxLen = 40): v is string[] => Array.isArray(v) && v.every(isStr) && v.length <= maxLen;

export function normalizeMarketplaceName(name: unknown): string {
  return isStr(name) ? name.toLowerCase().replace(/[^a-z0-9]+/g, '') : '';
}

export function safeMarketplaceAssetUrl(v: unknown): boolean {
  if (!isStr(v)) return false;
  const s = v.trim();
  if (s === '') return true;
  if (/^data:((image\/(png|jpe?g|gif|webp|avif|svg\+xml))|(video\/(mp4|webm)));base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return true;
  if (/^asset:\/\/[A-Za-z0-9._\-/]+$/.test(s)) return true;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return true;
  return false;
}

/** Same GLSL rules as marketplace/scripts/lib.mjs. */
export function validateMarketplaceShaderGlsl(glsl: unknown): string[] {
  const errors: string[] = [];
  if (!isStr(glsl)) return ['glsl must be a string'];
  if (glsl.length < 20 || glsl.length > 6000) errors.push('glsl must be 20..6000 characters');
  if (!/void\s+main\s*\(/.test(glsl)) errors.push('glsl must define void main()');
  if (!/\bgl_FragColor\b/.test(glsl)) errors.push('glsl must write gl_FragColor');
  if (glsl.includes('#')) errors.push('glsl must not contain preprocessor directives (#)');
  for (const word of ['while', 'for', 'sampler', 'texture', 'texture2D', 'discard', 'uniform', 'varying', 'attribute', 'precision']) {
    if (new RegExp(`\\b${word}\\b`).test(glsl)) errors.push(`glsl must not contain "${word}"`);
  }
  return errors;
}

function checkText(label: string, value: unknown, max: number, errors: string[]) {
  if (!isStr(value) || value.trim().length === 0) errors.push(`${label} must be a non-empty string`);
  else if (value.length > max) errors.push(`${label} must be at most ${max} characters`);
}

function checkElement(el: unknown, idx: number, seenIds: Set<string>, errors: string[], where: string) {
  const p = `${where} element ${idx + 1}`;
  if (!isObj(el)) { errors.push(`${p}: must be an object`); return; }
  if (!isStr(el.id) || !ELEMENT_ID_RE.test(el.id)) errors.push(`${p}: id must match ${ELEMENT_ID_RE}`);
  else if (seenIds.has(el.id)) errors.push(`${p}: duplicate element id "${el.id}"`);
  else seenIds.add(el.id);
  if (!ELEMENT_TYPES.has(String(el.type))) errors.push(`${p}: unknown element type "${String(el.type)}"`);
  if (!isStr(el.name) || el.name.length > 80) errors.push(`${p}: name must be 0..80 characters`);
  if (!isObj(el.position) || !isNum(el.position.x) || !isNum(el.position.y) || Math.abs(el.position.x) > 10000 || Math.abs(el.position.y) > 10000) errors.push(`${p}: position.x/y must be numbers in -10000..10000`);
  if (!isObj(el.size) || !isNum(el.size.width) || !isNum(el.size.height) || el.size.width < 8 || el.size.width > 10000 || el.size.height < 4 || el.size.height > 10000) errors.push(`${p}: size.width/height out of range`);
  if (!isNum(el.rotation) || Math.abs(el.rotation) > 3600) errors.push(`${p}: rotation must be a number`);
  if (!isNum(el.opacity) || el.opacity < 0 || el.opacity > 1) errors.push(`${p}: opacity must be 0..1`);
  if (!isBool(el.visible) || !isBool(el.locked)) errors.push(`${p}: visible and locked must be booleans`);
  if (!isNum(el.z)) errors.push(`${p}: z must be a number`);
  if (el.responsive !== 'scale' && el.responsive !== 'anchor') errors.push(`${p}: responsive must be "scale" or "anchor"`);
  if (!isObj(el.style)) errors.push(`${p}: style must be an object`);
  else {
    if (!isNum(el.style.fontSize) || el.style.fontSize < 6 || el.style.fontSize > 1200) errors.push(`${p}: style.fontSize must be 6..1200`);
    if (!isStr(el.style.color)) errors.push(`${p}: style.color must be a string`);
    if (isObj(el.style.effects) && !EFFECT_PRESETS.has(String(el.style.effects.preset))) errors.push(`${p}: style.effects.preset is not allowed`);
  }
  if (!isObj(el.config)) errors.push(`${p}: config must be an object`);
  else {
    if (el.type === 'svg') {
      const svg = el.config.svg;
      if (!isStr(svg) || !/<svg[\s>]/i.test(svg)) errors.push(`${p}: SVG element config.svg must contain an <svg> tag`);
      else if (svg.length > 60_000) errors.push(`${p}: SVG markup is too large`);
    }
    if (el.type === 'widget' && !WIDGETS.has(String(el.config.widget))) errors.push(`${p}: widget must be one of ${[...WIDGETS].join(', ')}`);
    if (el.type === 'audio-viz') {
      if (!AUDIO_MODES.has(String(el.config.mode))) errors.push(`${p}: audio-viz mode must be one of ${[...AUDIO_MODES].join(', ')}`);
      if (el.config.source !== 'demo' && el.config.source !== 'mic') errors.push(`${p}: audio-viz source must be demo or mic`);
    }
    if (el.type === 'component' && (!isStr(el.config.componentId) || !COMPONENT_ID_RE.test(el.config.componentId))) errors.push(`${p}: component config.componentId must match ${COMPONENT_ID_RE}`);
  }
  if (!isObj(el.animation) || !ANIMATION_TYPES.has(String(el.animation.type))) errors.push(`${p}: animation.type is not allowed`);
  if (el.layout !== undefined) {
    if (!isObj(el.layout)) errors.push(`${p}: layout must be an object when present`);
    else for (const cls of Object.keys(el.layout)) {
      if (!LAYOUT_CLASSES.has(cls)) continue;
      const r = el.layout[cls];
      const rp = `${p}: layout.${cls}`;
      if (!isObj(r)) { errors.push(`${rp} must be an object`); continue; }
      if (r.pinH !== undefined && !LAYOUT_PIN_H.has(String(r.pinH))) errors.push(`${rp}.pinH must be left, center or right`);
      if (r.pinV !== undefined && !LAYOUT_PIN_V.has(String(r.pinV))) errors.push(`${rp}.pinV must be top, middle or bottom`);
      if (r.scaleMode !== undefined && !LAYOUT_SCALE_MODES.has(String(r.scaleMode))) errors.push(`${rp}.scaleMode must be shortest, width or height`);
      if (r.scale !== undefined && (!isNum(r.scale) || r.scale < 0.05 || r.scale > 10)) errors.push(`${rp}.scale must be 0.05..10`);
      for (const k of ['minWidth', 'maxWidth', 'minHeight', 'maxHeight']) {
        const v = r[k];
        if (v !== undefined && v !== null && (!isNum(v) || v < 0 || v > 10000)) errors.push(`${rp}.${k} must be 0..10000`);
      }
      if (r.hide !== undefined && !isBool(r.hide)) errors.push(`${rp}.hide must be a boolean`);
      if (r.safe !== undefined && !isBool(r.safe)) errors.push(`${rp}.safe must be a boolean`);
    }
  }
}

function checkBackground(bg: unknown, where: string, errors: string[]) {
  if (!isObj(bg)) { errors.push(`${where}: background must be an object`); return; }
  if (!BACKGROUND_TYPES.has(String(bg.type))) errors.push(`${where}: background.type must be one of ${[...BACKGROUND_TYPES].join(', ')}`);
  if (isObj(bg.image) && !safeMarketplaceAssetUrl(bg.image.src)) errors.push(`${where}: background.image.src is not a safe URL or data image`);
  if (isObj(bg.video) && !safeMarketplaceAssetUrl(bg.video.src)) errors.push(`${where}: background.video.src is not a safe URL or data video`);
  if (isObj(bg.shader)) {
    if (!SHADER_PRESETS.has(String(bg.shader.preset))) errors.push(`${where}: background.shader.preset is not allowed`);
    if (isStr(bg.shader.glsl) && bg.shader.glsl.length > 0) {
      for (const e of validateMarketplaceShaderGlsl(bg.shader.glsl)) errors.push(`${where}: background.shader.glsl: ${e}`);
    }
  }
}

function checkTransition(t: unknown, where: string, errors: string[]) {
  if (!isObj(t)) { errors.push(`${where}: transition must be an object`); return; }
  if (!TRANSITION_TYPES.has(String(t.type))) errors.push(`${where}: transition.type is not allowed`);
  if (!isNum(t.duration) || t.duration < 100 || t.duration > 5000) errors.push(`${where}: transition.duration must be 100..5000`);
}

function checkElements(list: unknown, where: string, errors: string[], min = 1, max = 120) {
  if (!Array.isArray(list)) { errors.push(`${where}: elements must be an array`); return; }
  if (list.length < min || list.length > max) errors.push(`${where}: must have ${min}..${max} elements (has ${list.length})`);
  const seen = new Set<string>();
  list.forEach((el, i) => checkElement(el, i, seen, errors, where));
}

function checkTimeline(tl: unknown, where: string, elementIds: Set<string>, errors: string[]) {
  if (!isObj(tl)) { errors.push(`${where}: timeline must be an object`); return; }
  if (!isNum(tl.duration) || tl.duration < 200 || tl.duration > 600_000) errors.push(`${where}: timeline.duration must be 200..600000`);
  if (!Array.isArray(tl.tracks) || tl.tracks.length > 80) { errors.push(`${where}: timeline.tracks must be an array (max 80)`); return; }
  tl.tracks.forEach((tr, i) => {
    const p = `${where} timeline track ${i + 1}`;
    if (!isObj(tr)) { errors.push(`${p}: must be an object`); return; }
    if (!isStr(tr.elementId) || !elementIds.has(tr.elementId)) errors.push(`${p}: elementId must reference an element of this design`);
    if (!TIMELINE_PROPS.has(String(tr.property))) errors.push(`${p}: property must be one of ${[...TIMELINE_PROPS].join(', ')}`);
    if (!Array.isArray(tr.keyframes) || tr.keyframes.length === 0 || tr.keyframes.length > 120) errors.push(`${p}: keyframes must have 1..120 items`);
    else tr.keyframes.forEach((k, ki) => {
      if (!isObj(k) || !isNum(k.t) || !isNum(k.value)) errors.push(`${p} keyframe ${ki + 1}: t and value must be numbers`);
    });
  });
}

function checkDesign(design: unknown, where: string, errors: string[]) {
  if (!isObj(design)) { errors.push(`${where}: design must be an object`); return; }
  if (design.version !== 1 && design.version !== 2) errors.push(`${where}: design.version must be 1 or 2`);
  if (!isStr(design.id) || !ELEMENT_ID_RE.test(design.id)) errors.push(`${where}: design.id must match ${ELEMENT_ID_RE}`);
  checkText(`${where}: design.name`, design.name, 80, errors);
  if (isStr(design.description) && design.description.length > 400) errors.push(`${where}: design.description must be at most 400 characters`);
  if (!isStr(design.family) || design.family.length > 40) errors.push(`${where}: design.family must be a string (max 40)`);
  if (design.origin !== 'imported' && design.origin !== 'user') errors.push(`${where}: design.origin must be "imported" (or "user"); built-in origins are not accepted`);
  if (!isStr(design.createdAt) || !isStr(design.updatedAt)) errors.push(`${where}: design.createdAt and updatedAt must be date strings`);
  if (!isObj(design.canvas)) errors.push(`${where}: design.canvas must be an object`);
  else {
    if (!isNum(design.canvas.width) || design.canvas.width < 320 || design.canvas.width > 7680) errors.push(`${where}: canvas.width must be 320..7680`);
    if (!isNum(design.canvas.height) || design.canvas.height < 240 || design.canvas.height > 4320) errors.push(`${where}: canvas.height must be 240..4320`);
    checkBackground(design.canvas.background, `${where}: canvas`, errors);
    if (design.canvas.safeAreas !== undefined) {
      if (!isObj(design.canvas.safeAreas)) errors.push(`${where}: canvas.safeAreas must be an object`);
      else for (const cls of Object.keys(design.canvas.safeAreas)) {
        if (!LAYOUT_CLASSES.has(cls)) continue;
        const sa = design.canvas.safeAreas[cls];
        const sp = `${where}: canvas.safeAreas.${cls}`;
        if (!isObj(sa) || !isNum(sa.x) || !isNum(sa.y) || sa.x < 0 || sa.x > 0.3 || sa.y < 0 || sa.y > 0.3) errors.push(`${sp} must have x and y in 0..0.3`);
      }
    }
  }
  if (!isObj(design.theme) || !isStr(design.theme.accent)) errors.push(`${where}: theme.accent must be a color string`);
  checkElements(design.elements, where, errors);
  const elementIds = new Set(Array.isArray(design.elements) ? design.elements.filter((e): e is Record<string, unknown> => isObj(e) && isStr(e.id)).map((e) => e.id as string) : []);
  if (design.timeline !== undefined) checkTimeline(design.timeline, where, elementIds, errors);
  if (design.variantMode !== undefined && design.variantMode !== 'off' && design.variantMode !== 'rotate') errors.push(`${where}: variantMode must be "off" or "rotate"`);
  if (design.transition !== undefined) checkTransition(design.transition, where, errors);
  if (design.variants !== undefined) {
    if (!Array.isArray(design.variants) || design.variants.length > 12) errors.push(`${where}: variants must be an array (max 12)`);
    else design.variants.forEach((v, vi) => {
      const vp = `${where} variant ${vi + 1}`;
      if (!isObj(v)) { errors.push(`${vp}: must be an object`); return; }
      if (!isStr(v.name) || v.name.length === 0 || v.name.length > 60) errors.push(`${vp}: name must be 1..60 characters`);
      if (!isNum(v.durationSec) || v.durationSec < 3 || v.durationSec > 86_400) errors.push(`${vp}: durationSec must be 3..86400`);
      checkElements(v.elements, vp, errors);
      if (v.background !== undefined) checkBackground(v.background, vp, errors);
      if (v.transition !== undefined) checkTransition(v.transition, vp, errors);
    });
  }
}

export interface MarketplaceKnownItem {
  id: string;
  name: string;
  kind?: string;
}

export interface MarketplaceValidationOptions {
  fileName?: string;
  dirName?: string;
  known?: MarketplaceKnownItem[];
}

export interface MarketplaceValidationResult {
  ok: boolean;
  errors: string[];
  pkg?: Record<string, unknown>;
}

const defaultKnown: MarketplaceKnownItem[] = (officialCatalog.items as { id: string; name: string; kind?: string }[]).map((i) => ({ id: i.id, name: i.name, kind: i.kind }));

/**
 * Validate one design package with the same rules the Marketplace workflow uses
 * (marketplace/scripts/lib.mjs validateSubmissionText plus global id/name checks
 * against the official catalog).
 */
export function validateMarketplaceDesignPackage(text: string, opts: MarketplaceValidationOptions = {}): MarketplaceValidationResult {
  const errors: string[] = [];
  const fileName = opts.fileName ?? '';
  const dirName = opts.dirName ?? 'designs';
  if (typeof text !== 'string') return { ok: false, errors: ['file could not be read'] };
  if (new TextEncoder().encode(text).byteLength > MARKETPLACE_MAX_FILE_BYTES) errors.push(`file is too large (max ${MARKETPLACE_MAX_FILE_BYTES} bytes)`);
  for (const rule of TEXT_FORBIDDEN) if (rule.re.test(text)) errors.push(rule.msg);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    errors.push(`not valid JSON (${(e as Error).message})`);
    return { ok: false, errors };
  }
  if (!isObj(raw)) { errors.push('top level must be a JSON object'); return { ok: false, errors }; }
  const id = raw.id;
  if (!isStr(id) || !MARKETPLACE_ID_RE.test(id)) errors.push(`id must match ${MARKETPLACE_ID_RE} (lowercase letters, digits and dashes, 3..48 chars)`);
  else if (fileName && fileName !== `${id}.json`) errors.push(`file name must be "${id}.json" (file is "${fileName}")`);
  if (raw.kind !== 'design') errors.push('kind must be "design" or "plugin"');
  else if (dirName !== 'designs') errors.push('kind "design" must be placed in submissions/designs/');
  checkText('name', raw.name, 60, errors);
  checkText('author', raw.author, 60, errors);
  checkText('description', raw.description, 300, errors);
  checkText('license', raw.license, 40, errors);
  if (!isStr(raw.version) || !MARKETPLACE_SEMVER_RE.test(raw.version)) errors.push('version must be semver (for example 1.0.0)');
  if (raw.tags !== undefined && (!Array.isArray(raw.tags) || raw.tags.length > 8 || raw.tags.some((t) => !isStr(t) || t.length === 0 || t.length > 24))) errors.push('tags must be an array of up to 8 short strings');
  if (raw.updatedAt !== undefined && (!isStr(raw.updatedAt) || Number.isNaN(Date.parse(raw.updatedAt)))) errors.push('updatedAt must be an ISO date string');

  if (!isObj(raw.design)) errors.push('design package must contain a "design" object');
  else {
    checkDesign(raw.design, 'design', errors);
    if (isStr(raw.design.id) && raw.design.id !== id) errors.push(`design.id "${raw.design.id}" must equal the package id "${id}"`);
  }

  // Global id and display-name rules, checked against the official catalog.
  if (isStr(id) && MARKETPLACE_ID_RE.test(id)) {
    const known = opts.known ?? defaultKnown;
    if (known.some((k) => k.id === id)) errors.push(`duplicate id "${id}" is already used in the marketplace`);
  }
  const seenNames = new Map<string, string>();
  const builtin = new Set(BUILTIN_DESIGN_NAMES.map(normalizeMarketplaceName));
  const claim = (rawName: unknown, label: string) => {
    const norm = normalizeMarketplaceName(rawName);
    if (!norm) return;
    if (builtin.has(norm)) { errors.push(`${label} name "${String(rawName)}" duplicates a built-in preset name`); return; }
    const prev = seenNames.get(norm);
    if (prev && prev !== label) errors.push(`duplicate design name "${String(rawName)}" used by both ${prev} and ${label}`);
    else seenNames.set(norm, label);
  };
  claim(raw.name, `design package "${String(id)}"`);
  if (isObj(raw.design)) claim(raw.design.name, `design package "${String(id)}"`);
  for (const k of opts.known ?? defaultKnown) {
    const norm = normalizeMarketplaceName(k.name);
    if (norm) seenNames.set(norm, `existing ${k.kind ?? 'design'} package "${k.id}"`);
  }
  // Re-run claims against known names: a clash with an existing item is an error.
  const knownNames = new Map<string, string>();
  for (const k of opts.known ?? defaultKnown) {
    const norm = normalizeMarketplaceName(k.name);
    if (!norm) continue;
    knownNames.set(norm, `existing ${k.kind ?? 'design'} package "${k.id}"`);
  }
  if (isStr(raw.name) && knownNames.has(normalizeMarketplaceName(raw.name))) {
    errors.push(`duplicate design name "${raw.name}" used by both ${knownNames.get(normalizeMarketplaceName(raw.name))} and design package "${String(id)}"`);
  }
  if (isObj(raw.design) && isStr(raw.design.name) && knownNames.has(normalizeMarketplaceName(raw.design.name))
    && normalizeMarketplaceName(raw.design.name) !== normalizeMarketplaceName(raw.name)) {
    errors.push(`duplicate design name "${raw.design.name}" used by both ${knownNames.get(normalizeMarketplaceName(raw.design.name))} and design package "${String(id)}"`);
  }

  return { ok: errors.length === 0, errors, pkg: raw };
}

export interface MarketplaceMeta {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  license: string;
  tags: string[];
}

export function slugifyMarketplaceId(value: string): string {
  let slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  if (slug.length < 3) slug = `${slug || 'design'}-design`.slice(0, 48);
  if (!/^[a-z0-9]/.test(slug)) slug = `design-${slug}`.slice(0, 48);
  return slug || 'my-design';
}

export function defaultMarketplaceMeta(design: Design): MarketplaceMeta {
  return {
    id: slugifyMarketplaceId(design.name),
    name: design.name.trim().slice(0, 60) || 'My Design',
    version: '1.0.0',
    author: '',
    description: (design.description || `A fullscreen clock design called ${design.name}.`).slice(0, 300),
    license: 'MIT',
    tags: [],
  };
}

export interface MarketplacePackageBuild {
  id: string;
  fileName: string;
  packageText: string;
  catalogEntry: {
    id: string;
    kind: 'design';
    name: string;
    version: string;
    author: string;
    description: string;
    tags: string[];
    license: string;
    path: string;
    updatedAt: string;
  };
  validation: MarketplaceValidationResult;
  packageObject: Record<string, unknown>;
}

export function buildMarketplacePackage(design: Design, meta: MarketplaceMeta, known?: MarketplaceKnownItem[]): MarketplacePackageBuild {
  const now = new Date().toISOString();
  const id = meta.id.trim();
  const cleanName = meta.name.trim().slice(0, 60);
  const tags = meta.tags.map((t) => t.trim()).filter(Boolean).slice(0, 8);
  const cleanDesign = JSON.parse(JSON.stringify(design)) as Design;
  cleanDesign.id = id;
  cleanDesign.name = cleanName;
  cleanDesign.origin = 'imported';
  cleanDesign.updatedAt = now;
  if (cleanDesign.presetKey) delete cleanDesign.presetKey;
  const packageObject = {
    kind: 'design',
    id,
    name: cleanName,
    version: meta.version.trim(),
    author: meta.author.trim().slice(0, 60),
    description: meta.description.trim().slice(0, 300),
    license: meta.license.trim().slice(0, 40),
    tags,
    updatedAt: now,
    design: cleanDesign,
  };
  const packageText = JSON.stringify(packageObject, null, 2) + '\n';
  const fileName = `${id || 'package'}.json`;
  const validation = validateMarketplaceDesignPackage(packageText, { fileName, dirName: 'designs', known });
  return {
    id,
    fileName,
    packageText,
    catalogEntry: {
      id,
      kind: 'design',
      name: cleanName,
      version: packageObject.version,
      author: packageObject.author,
      description: packageObject.description,
      tags,
      license: packageObject.license,
      path: `submissions/designs/${id}.json`,
      updatedAt: now,
    },
    validation,
    packageObject,
  };
}

/* ------------------------------ Preview image ------------------------------ */

/** Tiny valid transparent PNG used only when no DOM canvas is available (tests / headless). */
export const FALLBACK_PREVIEW_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function cssColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const v = value.trim();
  if (v.startsWith('#')) return normalizeHex(v) ?? v;
  if (/^rgba?\([\d\s.,%]+\)$/.test(v) || /^hsla?\([\d\s.,%deg]+\)$/.test(v) || v === 'transparent') return v;
  return fallback;
}

function sampleTextForElement(el: Design['elements'][number]): string {
  const c = el.config ?? {};
  if (el.type === 'digital-clock' || el.type === 'timezone-clock' || el.type === 'flip-clock' || el.type === 'binary-clock' || el.type === 'word-clock') return '10:09';
  if (el.type === 'date') return 'WEDNESDAY · DEC 23';
  if (el.type === 'text') return String(c.text ?? el.name ?? '');
  if (el.type === 'timezone-label' || el.type === 'city-label') return String(c.city ?? c.label ?? el.name ?? '');
  if (el.type === 'utc-offset') return 'UTC';
  if (el.type === 'stopwatch' || el.type === 'countdown' || el.type === 'pomodoro') return '00:00';
  if (el.type === 'progress') return '72%';
  if (el.type === 'analog-clock') return '';
  return el.name || '';
}

/** Draw a real PNG preview of the design on a 1200x675 canvas. Returns base64 PNG data. */
export function createDesignPreviewPng(design: Design): { base64: string; width: number; height: number } {
  if (typeof document === 'undefined') return { base64: FALLBACK_PREVIEW_PNG_BASE64, width: 1, height: 1 };
  try {
    const canvas = document.createElement('canvas');
    const W = 1200;
    const H = 675;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { base64: FALLBACK_PREVIEW_PNG_BASE64, width: 1, height: 1 };
    const cw = design.canvas?.width || 1920;
    const ch = design.canvas?.height || 1080;
    const scale = Math.min(W / cw, H / ch);
    const ox = (W - cw * scale) / 2;
    const oy = (H - ch * scale) / 2;
    const bg = design.canvas?.background;
    ctx.fillStyle = cssColor(bg?.color, '#0b0d12');
    ctx.fillRect(0, 0, W, H);
    if (bg?.type === 'gradient' && bg.gradient?.stops?.length >= 2) {
      const angle = ((bg.gradient.angle || 135) * Math.PI) / 180;
      const g = ctx.createLinearGradient(W / 2 - Math.cos(angle) * W / 2, H / 2 - Math.sin(angle) * H / 2, W / 2 + Math.cos(angle) * W / 2, H / 2 + Math.sin(angle) * H / 2);
      for (const stop of bg.gradient.stops) g.addColorStop(Math.max(0, Math.min(1, stop.position)), cssColor(stop.color, '#000000'));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (bg?.type === 'animated' || bg?.type === 'shader') {
      const c1 = cssColor(bg.animated?.color1 ?? bg.shader?.color1, '#2a1a6b');
      const c2 = cssColor(bg.animated?.color2 ?? bg.shader?.color2, '#0e5e6f');
      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, c1);
      g.addColorStop(1, c2);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else if (bg?.type === 'image') {
      ctx.fillStyle = cssColor(bg.color, '#111520');
      ctx.fillRect(0, 0, W, H);
    }
    // Soft accent glow so the image looks like a designed clock preview.
    const accent = cssColor(design.theme?.accent, '#f5b06b');
    const glow = ctx.createRadialGradient(W * 0.78, H * 0.22, 0, W * 0.78, H * 0.22, W * 0.55);
    glow.addColorStop(0, accent + '33');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const elements = [...(design.elements ?? [])].filter((e) => e.visible !== false).sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
    for (const el of elements) {
      const x = ox + (el.position?.x ?? 0) * scale;
      const y = oy + (el.position?.y ?? 0) * scale;
      const w = Math.max(2, (el.size?.width ?? 0) * scale);
      const h = Math.max(2, (el.size?.height ?? 0) * scale);
      const opacity = el.opacity ?? 1;
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.translate(x, y);
      ctx.rotate(((el.rotation ?? 0) * Math.PI) / 180);
      ctx.globalAlpha = opacity;
      const style = el.style;
      if ((el.type === 'shape' || el.type === 'divider' || style?.background?.enabled) && el.type !== 'svg') {
        ctx.fillStyle = cssColor(style?.background?.color, el.type === 'shape' ? cssColor(style?.fill, accent) : 'rgba(255,255,255,0.08)');
        const r = Math.max(0, Math.min(w, h) * ((style?.background?.borderRadius ?? style?.shapeRadius ?? 0) / 100));
        const rx = Math.min(el.type === 'divider' ? h / 2 : r, w / 2, h / 2);
        const rr = (ctx as CanvasRenderingContext2D & { roundRect?: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect;
        if (typeof rr === 'function') {
          ctx.beginPath();
          rr.call(ctx, -w / 2, -h / 2, w, h, rx);
          ctx.fill();
        } else {
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
      }
      if (el.type === 'analog-clock') {
        const radius = Math.min(w, h) / 2;
        ctx.strokeStyle = cssColor(style?.color, accent);
        ctx.lineWidth = Math.max(2, radius * 0.04);
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(radius * 0.5, -radius * 0.18);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-radius * 0.1, -radius * 0.65);
        ctx.stroke();
      } else if (el.type !== 'shape' && el.type !== 'divider' && el.type !== 'svg') {
        const sample = sampleTextForElement(el);
        if (sample) {
          const size = Math.max(8, (style?.fontSize ?? 40) * scale);
          const weight = style?.fontWeight ?? 500;
          ctx.font = `${style?.fontStyle === 'italic' ? 'italic ' : ''}${weight} ${size}px "Segoe UI", Arial, sans-serif`;
          ctx.fillStyle = cssColor(style?.color, '#ffffff');
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const maxW = Math.max(w, 20);
          ctx.fillText(sample, 0, 0, maxW);
        }
      }
      ctx.restore();
    }
    // Small brand strip.
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(24, H - 64, Math.min(520, 20 + String(design.name || '').length * 14), 40);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 16px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(design.name || 'Fullscreen Clock').slice(0, 40), 42, H - 44);
    ctx.restore();
    const url = canvas.toDataURL('image/png');
    const base64 = url.slice(url.indexOf(',') + 1);
    return { base64, width: W, height: H };
  } catch {
    return { base64: FALLBACK_PREVIEW_PNG_BASE64, width: 1, height: 1 };
  }
}

/** Small consistency check used by tests and the preview writer. */
export function isPngBase64(base64: string): boolean {
  if (typeof base64 !== 'string' || base64.length < 16) return false;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64.replace(/\s+/g, ''))) return false;
  try {
    const bin = atob(base64.replace(/\s+/g, ''));
    return bin.length >= 8 && bin.charCodeAt(0) === 0x89 && bin.charCodeAt(1) === 0x50 && bin.charCodeAt(2) === 0x4e && bin.charCodeAt(3) === 0x47;
  } catch {
    return false;
  }
}

export { SHADER_ID_RE };
