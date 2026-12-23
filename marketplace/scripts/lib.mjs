/**
 * Shared validation library for the Fullscreen Clock marketplace.
 * Pure Node.js (no dependencies). Used by validate.mjs, build-catalog.mjs and selftest.mjs.
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, basename, relative, sep, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_FILE_BYTES = 400_000;
export const ID_RE = /^[a-z0-9][a-z0-9-]{2,47}$/;
export const SEMVER_RE = /^\d+\.\d+\.\d+$/;
export const ELEMENT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const SHADER_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const COMPONENT_ID_RE = /^cmp-[a-z0-9][a-z0-9-]{1,40}$/;
export const DEFAULT_UPDATED_AT = '2026-01-01T00:00:00.000Z';

/** Names shipped as built-in presets. A marketplace item may not reuse one of these names. */
export const BUILTIN_DESIGN_NAMES = [
  'Minimal', 'Midnight', 'Studio', 'Luxury', 'Retro', 'Terminal', 'Futuristic', 'Analog Classic',
  'Flip Studio', 'Ambient', 'OLED', 'Minimalist White',
];

/** Normalise a display name for duplicate checks: lowercase, letters and digits only. */
export function normalizeName(name) {
  return isStr(name) ? name.toLowerCase().replace(/[^a-z0-9]+/g, '') : '';
}

/**
 * Anti-bloat rule: no two contributions may share a display name, and no design may reuse a built-in preset name.
 * Checks package names, inner design names, shader names and component names.
 */
export function collectNameConflicts(packages) {
  const errors = [];
  const builtin = new Set(BUILTIN_DESIGN_NAMES.map(normalizeName));
  const owners = new Map();
  const claim = (rawName, owner, kind) => {
    const norm = normalizeName(rawName);
    if (!norm) return;
    if (kind === 'design' && builtin.has(norm)) {
      errors.push(`${owner}: ${kind} name "${rawName}" duplicates a built-in preset name`);
      return;
    }
    const prev = owners.get(norm);
    if (prev && prev.owner !== owner) errors.push(`duplicate ${kind} name "${rawName}" used by both ${prev.owner} and ${owner}`);
    else owners.set(norm, { owner, kind, rawName });
  };
  for (const { pkg } of packages) {
    const owner = `${pkg.kind} package "${pkg.id}"`;
    claim(pkg.name, owner, pkg.kind === 'design' ? 'design' : 'package');
    if (pkg.kind === 'design') {
      if (isObj(pkg.design)) claim(pkg.design.name, owner, 'design');
      continue;
    }
    if (Array.isArray(pkg.designs)) for (const d of pkg.designs) if (isObj(d)) claim(d.name, owner, 'design');
    if (Array.isArray(pkg.shaders)) for (const sh of pkg.shaders) if (isObj(sh)) claim(sh.name, owner, 'shader');
    if (Array.isArray(pkg.components)) for (const c of pkg.components) if (isObj(c)) claim(c.name, owner, 'component');
  }
  return errors;
}

export const ELEMENT_TYPES = new Set([
  'digital-clock', 'analog-clock', 'flip-clock', 'binary-clock', 'word-clock', 'date', 'timezone-label', 'city-label',
  'utc-offset', 'timezone-clock', 'progress', 'stopwatch', 'countdown', 'pomodoro', 'weather', 'text', 'divider', 'shape',
  'svg', 'widget', 'audio-viz', 'component',
]);
export const BACKGROUND_TYPES = new Set(['solid', 'gradient', 'image', 'video', 'animated', 'shader']);
export const SHADER_PRESETS = new Set(['aurora', 'plasma', 'waves', 'ripple', 'nebula', 'custom']);
export const ANIMATION_TYPES = new Set([
  'none', 'fade', 'slide', 'scale', 'rotate', 'pulse', 'float', 'breathe', 'blur-in', 'flip-x', 'flip-y', 'wipe', 'reveal',
  'spring', 'zoom', 'glitch',
]);
export const TRANSITION_TYPES = new Set(['none', 'crossfade', 'slide', 'zoom', 'blur', 'wipe', 'flip', 'glitch']);
export const TIMELINE_PROPS = new Set(['x', 'y', 'scale', 'rotation', 'opacity']);
export const WIDGETS = new Set(['moon-phase', 'sun-arc', 'calendar-month']);
export const AUDIO_MODES = new Set(['bars', 'wave', 'ring', 'pulse']);
export const EFFECT_PRESETS = new Set(['none', 'chromatic', 'glitch', 'vhs', 'bloom', 'pixel']);
const LAYOUT_CLASSES = new Set(['wide', 'square', 'portrait']);
const LAYOUT_PIN_H = new Set(['left', 'center', 'right']);
const LAYOUT_PIN_V = new Set(['top', 'middle', 'bottom']);
const LAYOUT_SCALE_MODES = new Set(['shortest', 'width', 'height']);

const TEXT_FORBIDDEN = [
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

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v) => typeof v === 'string';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isBool = (v) => typeof v === 'boolean';
const isStrArray = (v, maxLen = 40) => Array.isArray(v) && v.every((x) => isStr(x)) && v.length <= maxLen;

export function safeAssetUrl(v) {
  if (!isStr(v)) return false;
  const s = v.trim();
  if (s === '') return true;
  if (/^data:((image\/(png|jpe?g|gif|webp|avif|svg\+xml))|(video\/(mp4|webm)));base64,[A-Za-z0-9+/=\s]+$/i.test(s)) return true;
  if (/^asset:\/\/[A-Za-z0-9._\-/]+$/.test(s)) return true;
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return true;
  return false;
}

/** Validate a custom fragment shader body (WebGL1, wrapped by the app with its own uniform header). */
export function validateShaderGlsl(glsl) {
  const errors = [];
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

function checkText(label, value, max, errors) {
  if (!isStr(value) || value.trim().length === 0) errors.push(`${label} must be a non-empty string`);
  else if (value.length > max) errors.push(`${label} must be at most ${max} characters`);
}

function checkElement(el, idx, seenIds, errors, where) {
  const p = `${where} element ${idx + 1}`;
  if (!isObj(el)) { errors.push(`${p}: must be an object`); return; }
  if (!isStr(el.id) || !ELEMENT_ID_RE.test(el.id)) errors.push(`${p}: id must match ${ELEMENT_ID_RE}`);
  else if (seenIds.has(el.id)) errors.push(`${p}: duplicate element id "${el.id}"`);
  else seenIds.add(el.id);
  if (!ELEMENT_TYPES.has(el.type)) errors.push(`${p}: unknown element type "${String(el.type)}"`);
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
    if (isObj(el.style.effects) && !EFFECT_PRESETS.has(el.style.effects.preset)) errors.push(`${p}: style.effects.preset is not allowed`);
  }
  if (!isObj(el.config)) errors.push(`${p}: config must be an object`);
  else {
    if (el.type === 'svg') {
      const svg = el.config.svg;
      if (!isStr(svg) || !/<svg[\s>]/i.test(svg)) errors.push(`${p}: SVG element config.svg must contain an <svg> tag`);
      else if (svg.length > 60_000) errors.push(`${p}: SVG markup is too large`);
    }
    if (el.type === 'widget' && !WIDGETS.has(el.config.widget)) errors.push(`${p}: widget must be one of ${[...WIDGETS].join(', ')}`);
    if (el.type === 'audio-viz') {
      if (!AUDIO_MODES.has(el.config.mode)) errors.push(`${p}: audio-viz mode must be one of ${[...AUDIO_MODES].join(', ')}`);
      if (el.config.source !== 'demo' && el.config.source !== 'mic') errors.push(`${p}: audio-viz source must be demo or mic`);
    }
    if (el.type === 'component' && (!isStr(el.config.componentId) || !COMPONENT_ID_RE.test(el.config.componentId))) errors.push(`${p}: component config.componentId must match ${COMPONENT_ID_RE}`);
  }
  if (!isObj(el.animation) || !ANIMATION_TYPES.has(el.animation.type)) errors.push(`${p}: animation.type is not allowed`);
  if (el.layout !== undefined) {
    if (!isObj(el.layout)) errors.push(`${p}: layout must be an object when present`);
    else for (const cls of Object.keys(el.layout)) {
      if (!LAYOUT_CLASSES.has(cls)) continue;
      const r = el.layout[cls];
      const rp = `${p}: layout.${cls}`;
      if (!isObj(r)) { errors.push(`${rp} must be an object`); continue; }
      if (r.pinH !== undefined && !LAYOUT_PIN_H.has(r.pinH)) errors.push(`${rp}.pinH must be left, center or right`);
      if (r.pinV !== undefined && !LAYOUT_PIN_V.has(r.pinV)) errors.push(`${rp}.pinV must be top, middle or bottom`);
      if (r.scaleMode !== undefined && !LAYOUT_SCALE_MODES.has(r.scaleMode)) errors.push(`${rp}.scaleMode must be shortest, width or height`);
      if (r.scale !== undefined && (!isNum(r.scale) || r.scale < 0.05 || r.scale > 10)) errors.push(`${rp}.scale must be 0.05..10`);
      for (const k of ['minWidth', 'maxWidth', 'minHeight', 'maxHeight']) {
        if (r[k] !== undefined && r[k] !== null && (!isNum(r[k]) || r[k] < 0 || r[k] > 10000)) errors.push(`${rp}.${k} must be 0..10000`);
      }
      if (r.hide !== undefined && !isBool(r.hide)) errors.push(`${rp}.hide must be a boolean`);
      if (r.safe !== undefined && !isBool(r.safe)) errors.push(`${rp}.safe must be a boolean`);
    }
  }
}

function checkBackground(bg, where, errors) {
  if (!isObj(bg)) { errors.push(`${where}: background must be an object`); return; }
  if (!BACKGROUND_TYPES.has(bg.type)) errors.push(`${where}: background.type must be one of ${[...BACKGROUND_TYPES].join(', ')}`);
  if (isObj(bg.image) && !safeAssetUrl(bg.image.src)) errors.push(`${where}: background.image.src is not a safe URL or data image`);
  if (isObj(bg.video) && !safeAssetUrl(bg.video.src)) errors.push(`${where}: background.video.src is not a safe URL or data video`);
  if (isObj(bg.shader)) {
    if (!SHADER_PRESETS.has(bg.shader.preset)) errors.push(`${where}: background.shader.preset is not allowed`);
    if (isStr(bg.shader.glsl) && bg.shader.glsl.length > 0) {
      for (const e of validateShaderGlsl(bg.shader.glsl)) errors.push(`${where}: background.shader.glsl: ${e}`);
    }
  }
}

function checkTransition(t, where, errors) {
  if (!isObj(t)) { errors.push(`${where}: transition must be an object`); return; }
  if (!TRANSITION_TYPES.has(t.type)) errors.push(`${where}: transition.type is not allowed`);
  if (!isNum(t.duration) || t.duration < 100 || t.duration > 5000) errors.push(`${where}: transition.duration must be 100..5000`);
}

function checkElements(list, where, errors, min = 1, max = 120) {
  if (!Array.isArray(list)) { errors.push(`${where}: elements must be an array`); return; }
  if (list.length < min || list.length > max) errors.push(`${where}: must have ${min}..${max} elements (has ${list.length})`);
  const seen = new Set();
  list.forEach((el, i) => checkElement(el, i, seen, errors, where));
}

function checkTimeline(tl, where, elementIds, errors) {
  if (!isObj(tl)) { errors.push(`${where}: timeline must be an object`); return; }
  if (!isNum(tl.duration) || tl.duration < 200 || tl.duration > 600_000) errors.push(`${where}: timeline.duration must be 200..600000`);
  if (!Array.isArray(tl.tracks) || tl.tracks.length > 80) { errors.push(`${where}: timeline.tracks must be an array (max 80)`); return; }
  tl.tracks.forEach((tr, i) => {
    const p = `${where} timeline track ${i + 1}`;
    if (!isObj(tr)) { errors.push(`${p}: must be an object`); return; }
    if (!isStr(tr.elementId) || !elementIds.has(tr.elementId)) errors.push(`${p}: elementId must reference an element of this design`);
    if (!TIMELINE_PROPS.has(tr.property)) errors.push(`${p}: property must be one of ${[...TIMELINE_PROPS].join(', ')}`);
    if (!Array.isArray(tr.keyframes) || tr.keyframes.length === 0 || tr.keyframes.length > 120) errors.push(`${p}: keyframes must have 1..120 items`);
    else tr.keyframes.forEach((k, ki) => {
      if (!isObj(k) || !isNum(k.t) || !isNum(k.value)) errors.push(`${p} keyframe ${ki + 1}: t and value must be numbers`);
    });
  });
}

/** Validate one design object. Returns a list of error strings (with `where` prefix). */
export function validateDesign(design, where, errors, opts = {}) {
  const { requireImportedOrigin = true } = opts;
  if (!isObj(design)) { errors.push(`${where}: design must be an object`); return; }
  if (design.version !== 1 && design.version !== 2) errors.push(`${where}: design.version must be 1 or 2`);
  if (!isStr(design.id) || !ELEMENT_ID_RE.test(design.id)) errors.push(`${where}: design.id must match ${ELEMENT_ID_RE}`);
  checkText(`${where}: design.name`, design.name, 80, errors);
  if (isStr(design.description) && design.description.length > 400) errors.push(`${where}: design.description must be at most 400 characters`);
  if (!isStr(design.family) || design.family.length > 40) errors.push(`${where}: design.family must be a string (max 40)`);
  if (requireImportedOrigin) {
    if (design.origin !== 'imported' && design.origin !== 'user') errors.push(`${where}: design.origin must be "imported" (or "user"); built-in origins are not accepted`);
  }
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
  const elementIds = new Set(Array.isArray(design.elements) ? design.elements.filter((e) => isObj(e) && isStr(e.id)).map((e) => e.id) : []);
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

/**
 * Validate the raw JSON text for forbidden content and size.
 * Returns { ok, pkg, kind, errors }.
 */
export function validateSubmissionText(text, filePath) {
  const errors = [];
  const base = basename(filePath);
  if (typeof text !== 'string') return { errors: ['file could not be read'], pkg: null };
  if (Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES) errors.push(`file is too large (max ${MAX_FILE_BYTES} bytes)`);
  for (const rule of TEXT_FORBIDDEN) if (rule.re.test(text)) errors.push(rule.msg);
  let pkg;
  try {
    pkg = JSON.parse(text);
  } catch (e) {
    errors.push(`not valid JSON (${e.message})`);
    return { errors, pkg: null };
  }
  if (!isObj(pkg)) { errors.push('top level must be a JSON object'); return { errors, pkg: null }; }
  const id = pkg.id;
  if (!isStr(id) || !ID_RE.test(id)) errors.push(`id must match ${ID_RE} (lowercase letters, digits and dashes, 3..48 chars)`);
  else if (base !== `${id}.json`) errors.push(`file name must be "${id}.json" (file is "${base}")`);
  const dirName = basename(dirname(resolve(filePath)));
  if (pkg.kind !== 'design' && pkg.kind !== 'plugin') errors.push('kind must be "design" or "plugin"');
  else {
    const expectedDir = pkg.kind === 'design' ? 'designs' : 'plugins';
    if (dirName !== expectedDir) errors.push(`kind "${pkg.kind}" must be placed in submissions/${expectedDir}/`);
  }
  checkText('name', pkg.name, 60, errors);
  checkText('author', pkg.author, 60, errors);
  checkText('description', pkg.description, 300, errors);
  checkText('license', pkg.license, 40, errors);
  if (!isStr(pkg.version) || !SEMVER_RE.test(pkg.version)) errors.push('version must be semver (for example 1.0.0)');
  if (pkg.tags !== undefined && (!Array.isArray(pkg.tags) || pkg.tags.length > 8 || pkg.tags.some((t) => !isStr(t) || t.length === 0 || t.length > 24))) errors.push('tags must be an array of up to 8 short strings');
  if (pkg.updatedAt !== undefined && (!isStr(pkg.updatedAt) || Number.isNaN(Date.parse(pkg.updatedAt)))) errors.push('updatedAt must be an ISO date string');

  if (pkg.kind === 'design') {
    if (!isObj(pkg.design)) errors.push('design package must contain a "design" object');
    else {
      validateDesign(pkg.design, 'design', errors);
      if (isStr(pkg.design.id) && pkg.design.id !== pkg.id) errors.push(`design.id "${pkg.design.id}" must equal the package id "${pkg.id}"`);
    }
  } else if (pkg.kind === 'plugin') {
    if (pkg.designs !== undefined) {
      if (!Array.isArray(pkg.designs) || pkg.designs.length > 8) errors.push('designs must be an array (max 8)');
      else pkg.designs.forEach((d, i) => {
        validateDesign(d, `designs[${i}]`, errors);
        if (isObj(d) && isStr(d.id) && !ELEMENT_ID_RE.test(d.id)) errors.push(`designs[${i}]: design.id must match ${ELEMENT_ID_RE}`);
      });
    }
    if (pkg.shaders !== undefined) {
      if (!Array.isArray(pkg.shaders) || pkg.shaders.length > 8) errors.push('shaders must be an array (max 8)');
      else pkg.shaders.forEach((s, i) => {
        const p = `shaders[${i}]`;
        if (!isObj(s)) { errors.push(`${p}: must be an object`); return; }
        if (!isStr(s.id) || !SHADER_ID_RE.test(s.id)) errors.push(`${p}: id must match ${SHADER_ID_RE}`);
        if (!isStr(s.name) || s.name.length === 0 || s.name.length > 60) errors.push(`${p}: name must be 1..60 characters`);
        for (const e of validateShaderGlsl(s.glsl)) errors.push(`${p}: ${e}`);
      });
    }
    if (pkg.components !== undefined) {
      if (!Array.isArray(pkg.components) || pkg.components.length > 8) errors.push('components must be an array (max 8)');
      else pkg.components.forEach((c, i) => {
        const p = `components[${i}]`;
        if (!isObj(c)) { errors.push(`${p}: must be an object`); return; }
        if (!isStr(c.id) || !COMPONENT_ID_RE.test(c.id)) errors.push(`${p}: id must match ${COMPONENT_ID_RE}`);
        if (!isStr(c.name) || c.name.length === 0 || c.name.length > 60) errors.push(`${p}: name must be 1..60 characters`);
        if (!isNum(c.width) || c.width < 8 || c.width > 4000) errors.push(`${p}: width must be 8..4000`);
        if (!isNum(c.height) || c.height < 8 || c.height > 4000) errors.push(`${p}: height must be 8..4000`);
        checkElements(c.elements, p, errors, 1, 40);
      });
    }
    if (!pkg.designs && !pkg.shaders && !pkg.components) errors.push('plugin package must contribute at least one of designs, shaders or components');
  }
  return { errors, pkg };
}

/** Global id uniqueness across packages, shaders, components and inner design ids. */
export function collectGlobalIds(packages) {
  const errors = [];
  const owners = new Map();
  const claim = (id, owner) => {
    if (!isStr(id)) return;
    const prev = owners.get(id);
    if (prev && prev !== owner) errors.push(`duplicate id "${id}" used by both ${prev} and ${owner}`);
    else owners.set(id, owner);
  };
  const list = [];
  for (const { pkg } of packages) {
    claim(pkg.id, pkg.kind === 'design' ? 'design package' : 'plugin package');
    list.push(pkg);
  }
  for (const pkg of list) {
    if (pkg.kind === 'design') continue; // design.id equals package id and was claimed above
    if (Array.isArray(pkg.designs)) pkg.designs.forEach((d, i) => { if (isObj(d)) claim(d.id, `design in plugin "${pkg.id}"`); });
    if (Array.isArray(pkg.shaders)) pkg.shaders.forEach((s, i) => { if (isObj(s)) claim(s.id, `shader in plugin "${pkg.id}"`); });
    if (Array.isArray(pkg.components)) pkg.components.forEach((c, i) => { if (isObj(c)) claim(c.id, `component in plugin "${pkg.id}"`); });
  }
  return errors;
}

export const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const MARKETPLACE_DIR = resolve(SCRIPT_DIR, '..');
export const REPO_ROOT = resolve(MARKETPLACE_DIR, '..');
export const SUBMISSIONS_DIR = join(MARKETPLACE_DIR, 'submissions');
export const CATALOG_PATH = join(MARKETPLACE_DIR, 'catalog.json');

/** List all submission JSON files (designs + plugins), sorted for stable output. */
export function listSubmissionFiles(dir = SUBMISSIONS_DIR) {
  const files = [];
  for (const sub of ['designs', 'plugins']) {
    const d = join(dir, sub);
    if (!existsSync(d)) continue;
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      if (statSync(full).isFile() && name.toLowerCase().endsWith('.json')) files.push(full);
    }
  }
  return files;
}

/** Validate one submission file by path. Returns { file, rel, errors, pkg }. */
export function validateFile(filePath) {
  const rel = relative(REPO_ROOT, filePath).split(sep).join('/');
  let text;
  try { text = readFileSync(filePath, 'utf8'); } catch (e) { return { file: rel, errors: [`could not read file (${e.message})`], pkg: null }; }
  const res = validateSubmissionText(text, filePath);
  return { file: rel, errors: res.errors, pkg: res.pkg };
}

/** Validate all submissions under a directory. Returns { errors: string[], results: [...] }. */
export function validateAll(dir = SUBMISSIONS_DIR) {
  const files = listSubmissionFiles(dir);
  const results = files.map(validateFile);
  const errors = [];
  for (const r of results) for (const e of r.errors) errors.push(`${r.file}: ${e}`);
  const valid = results.filter((r) => r.errors.length === 0 && r.pkg);
  const globalErrors = collectGlobalIds(valid);
  for (const e of globalErrors) errors.push(`submissions: ${e}`);
  const nameErrors = collectNameConflicts(valid);
  for (const e of nameErrors) errors.push(`submissions: ${e}`);
  if (files.length === 0) errors.push('submissions: no submission files found under marketplace/submissions/designs or /plugins');
  return { errors, results };
}
