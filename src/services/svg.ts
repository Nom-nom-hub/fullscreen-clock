/**
 * SVG sanitizer. Pure text processing, no DOM and no code execution.
 * Only a fixed allowlist of static SVG tags and safe attributes survives.
 * Scripts, event handlers, styles, external links and embedded HTML are removed.
 */

const ALLOWED_TAGS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'circle', 'rect', 'ellipse', 'line', 'polyline', 'polygon',
  'lineargradient', 'radialgradient', 'stop', 'clippath', 'mask', 'pattern', 'marker', 'text', 'tspan', 'title', 'desc',
  'filter', 'fegaussianblur', 'feoffset', 'feblend', 'fecolormatrix', 'fecomposite', 'feflood', 'femergenode', 'femerge',
]);

/** Elements removed together with their content. */
const DROP_WITH_CONTENT = ['script', 'foreignobject', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'animate', 'set', 'handler', 'listener'];

const MAX_SVG_LENGTH = 80_000;

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isSafeAttrValue(name: string, raw: string): boolean {
  const value = raw.trim();
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value)) return false;
  if (/javascript:|vbscript:|data:text\/html|expression\s*\(|@import|behaviou?r\s*:|-moz-binding/i.test(value)) return false;
  // Only local references (#id) are allowed inside url(...)
  const urls = value.match(/url\s*\(([^)]*)\)/gi);
  if (urls) {
    for (const u of urls) {
      const inner = u.replace(/^url\s*\(\s*/i, '').replace(/\)\s*$/, '').replace(/^['"]|['"]$/g, '').trim();
      if (!inner.startsWith('#')) return false;
    }
  }
  if (name === 'href' || name === 'xlink:href') return value.startsWith('#');
  if (name === 'id') return /^[A-Za-z_][A-Za-z0-9_.-]{0,79}$/.test(value);
  if (name === 'class') return /^[A-Za-z0-9 _-]{0,120}$/.test(value);
  return true;
}

/** Canonical SVG spelling for tags and attributes (SVG is case-sensitive). */
const CANONICAL_TAGS: Record<string, string> = {
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  clippath: 'clipPath',
  fegaussianblur: 'feGaussianBlur',
  feoffset: 'feOffset',
  feblend: 'feBlend',
  fecolormatrix: 'feColorMatrix',
  fecomposite: 'feComposite',
  feflood: 'feFlood',
  femergenode: 'feMergeNode',
  femerge: 'feMerge',
};
const CANONICAL_ATTRS: Record<string, string> = {
  viewbox: 'viewBox',
  preserveaspectratio: 'preserveAspectRatio',
  gradientunits: 'gradientUnits',
  gradienttransform: 'gradientTransform',
  spreadmethod: 'spreadMethod',
  patternunits: 'patternUnits',
  patterntransform: 'patternTransform',
  patterncontentunits: 'patternContentUnits',
  clippathunits: 'clipPathUnits',
  maskunits: 'maskUnits',
  maskcontentunits: 'maskContentUnits',
  markerwidth: 'markerWidth',
  markerheight: 'markerHeight',
  markerunits: 'markerUnits',
  refx: 'refX',
  refy: 'refY',
  startoffset: 'startOffset',
  textlength: 'textLength',
  lengthadjust: 'lengthAdjust',
  stddeviation: 'stdDeviation',
  basefrequency: 'baseFrequency',
  numoctaves: 'numOctaves',
  stitchtiles: 'stitchTiles',
  tablevalues: 'tableValues',
  xchannelselector: 'xChannelSelector',
  ychannelselector: 'yChannelSelector',
  filterunits: 'filterUnits',
  primitiveunits: 'primitiveUnits',
};

function sanitizeTag(tag: string): string {
  const m = /^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9:-]*)([\s\S]*?)(\/?)\s*>$/.exec(tag);
  if (!m) return '';
  const closing = m[1] === '/';
  const lower = m[2].toLowerCase();
  const name = CANONICAL_TAGS[lower] ?? lower;
  const attrsRaw = m[3] ?? '';
  const selfClose = m[4] === '/';
  if (!ALLOWED_TAGS.has(lower)) return '';
  if (closing) return `</${name}>`;
  if (name === 'svg' && closing === false && /^<\s*svg/i.test(tag) === false) return '';
  const parts: string[] = [];
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>`=]+)))?/g;
  let am: RegExpExecArray | null;
  let count = 0;
  while ((am = attrRe.exec(attrsRaw)) !== null && count < 40) {
    const rawName = am[1];
    const lname = rawName.toLowerCase();
    const value = am[2] ?? am[3] ?? am[4] ?? '';
    if (lname.startsWith('on')) continue;
    if (lname === 'style' || lname === 'src' || lname === 'srcset' || lname === 'formaction' || lname === 'action') continue;
    if (rawName.includes(':')) {
      // Only xlink:href and xml:space / xmlns declarations are kept.
      if (!/^xlink:href$|^xml:space$|^xmlns(:xlink)?$/i.test(rawName)) continue;
    }
    if (am[2] === undefined && am[3] === undefined && am[4] === undefined) {
      // Bare attribute: keep a small set of boolean/presentation attributes, drop anything unknown.
      if (!/^(xmlns|xlink:href)$/i.test(lname)) continue;
    }
    if (!isSafeAttrValue(lname, value)) continue;
    // Namespace URLs must point to the SVG namespace only.
    if (lname === 'xmlns' && value !== 'http://www.w3.org/2000/svg' && value !== 'http://www.w3.org/1999/xlink') continue;
    const outName = rawName.includes(':') ? rawName : (CANONICAL_ATTRS[lname] ?? lname);
    parts.push(`${outName}="${escapeAttr(value)}"`);
    count++;
  }
  return `<${name}${parts.length ? ' ' + parts.join(' ') : ''}${selfClose ? '/' : ''}>`;
}

/** Return safe inline SVG markup, or '' when the input has no usable SVG. */
export function sanitizeSvg(input: unknown, maxLength = MAX_SVG_LENGTH): string {
  if (typeof input !== 'string') return '';
  let s = input.trim();
  if (!s || s.length > Math.max(200, maxLength)) return '';
  // Keep only the first <svg ...> ... </svg> block.
  const start = s.search(/<svg[\s>]/i);
  if (start < 0) return '';
  s = s.slice(start);
  s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[^>]*>/gi, '');
  // Remove dropped elements with their content (non-greedy, repeated for nested cases).
  for (let pass = 0; pass < 3; pass++) {
    for (const tag of DROP_WITH_CONTENT) {
      const re = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
      s = s.replace(re, '');
      const reSelf = new RegExp(`<${tag}\\b[^>]*\\/>`, 'gi');
      s = s.replace(reSelf, '');
    }
  }
  // Remove any remaining XML/HTML declarations that look like tags in disallowed containers.
  s = s.replace(/<\/?(?:!doctype|!entity)[^>]*>/gi, '');
  // Sanitize every tag, drop everything else that looks like a tag.
  s = s.replace(/<\/?[a-zA-Z][^>]*>/g, (tag) => sanitizeTag(tag));
  // Drop orphan closing tags or malformed sequences that survived.
  if (!/^<svg[\s>]/i.test(s)) return '';
  // The root must close properly.
  if (/<\/svg\s*>/i.test(s)) {
    const end = s.search(/<\/svg\s*>/i);
    s = s.slice(0, end + s.slice(end).indexOf('>') + 1);
  } else if (/^<svg[^>]*\/>\s*$/i.test(s)) {
    // A self-closing root becomes a normal open/close pair.
    s = s.replace(/\/>\s*$/i, '></svg>');
  } else {
    s = `${s}</svg>`;
  }
  if (!s.startsWith('<svg')) s = `<svg xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
  if (!/\sxmlns=/.test(s.slice(0, 300))) s = s.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return s.length <= maxLength ? s : '';
}

/** Extract width/height/viewBox hints for the renderer. Pure and safe. */
export function svgViewBox(markup: string): { width: number; height: number } | null {
  if (!markup) return null;
  const tag = /^<svg[^>]*>/i.exec(markup)?.[0];
  if (!tag) return null;
  const vb = /viewBox\s*=\s*"([^"]+)"/i.exec(tag)?.[1];
  if (vb) {
    const p = vb.trim().split(/[\s,]+/).map(Number);
    if (p.length === 4 && p.every(Number.isFinite) && p[2] > 0 && p[3] > 0) return { width: p[2], height: p[3] };
  }
  const w = Number(/\bwidth\s*=\s*"([\d.]+)/i.exec(tag)?.[1]);
  const h = Number(/\bheight\s*=\s*"([\d.]+)/i.exec(tag)?.[1]);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) return { width: w, height: h };
  return null;
}

/** Data URL for an SVG preview inside an <img> tag (no script execution in image context). */
export function svgToDataUrl(markup: string): string {
  const safe = sanitizeSvg(markup);
  if (!safe) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safe)}`;
}
