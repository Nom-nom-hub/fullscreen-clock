import type { Design, DesignVariant } from './types';

/** Largest local video that can travel inside a portable design file. */
export const MAX_VIDEO_BYTES = 48 * 1024 * 1024;
/** Maximum custom/imported designs kept in one library and maximum designs accepted from one file. */
export const MAX_LIBRARY_DESIGNS = 200;
/** Maximum distinct local videos one portable file or export can carry. */
export const MAX_PORTABLE_VIDEOS = 40;
const MAX_EMBEDDED_IMAGE_CHARS = 4_000_000;
const MAX_EMBEDDED_VIDEO_CHARS = 4_000_000;
const POSTER_CHARS = 900_000;
/** One portable JSON file can carry a 48 MB video (about 64 MB as base64) plus design data. */
export const MAX_PORTABLE_FILE_BYTES = 72_000_000;

export interface PortableAsset {
  id: string;
  kind: 'video';
  name: string;
  type: string;
  dataBase64: string;
  bytes: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Strict base64 decode (accepts an optional data URL prefix and whitespace). Returns null for bad input. */
export function decodeBase64Strict(input: unknown, maxChars = Number.POSITIVE_INFINITY): Uint8Array | null {
  if (typeof input !== 'string') return null;
  let text = input.trim();
  const comma = text.indexOf(',');
  if (/^data:[^,]*;base64,/i.test(text) && comma >= 0) text = text.slice(comma + 1);
  if (!text) return null;
  if (text.length > maxChars) return null;
  text = text.replace(/\s+/g, '');
  if (text.length === 0 || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  try {
    const bin = atob(text);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** UTF-8 byte size, so a file with non-ASCII text uses the same limit as File.size on import. */
export function portableTextByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/** Byte length of valid base64 text without decoding it again. */
export function base64DecodedLength(input: string): number {
  const text = input.replace(/\s+/g, '');
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((text.length * 3) / 4) - padding);
}

/** MIME type implied by a supported video filename, or null for an unsupported extension. */
export function videoMimeTypeForName(name: string): string | null {
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mov') return 'video/quicktime';
  return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

const ascii = (bytes: Uint8Array, start: number, end: number): string => {
  if (bytes.length < end) return '';
  let out = '';
  for (let i = start; i < end; i++) out += String.fromCharCode(bytes[i]);
  return out;
};

/** Container sniffing from magic bytes. Only MP4/MOV (ISO BMFF) and WebM are accepted. */
export function sniffVideoContainer(bytes: Uint8Array): 'mp4' | 'webm' | null {
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  // QuickTime and common MP4 brands all use the ISO BMFF ftyp box.
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === 'ftyp') return 'mp4';
  return null;
}

/** Raster image type from magic bytes. */
export function sniffImageType(bytes: Uint8Array): 'png' | 'jpeg' | 'gif' | 'webp' | 'avif' | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  const gif = ascii(bytes, 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') return 'gif';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'webp';
  if (ascii(bytes, 4, 8) === 'ftyp' && /^(avif|avis|mif1|msf1)$/.test(ascii(bytes, 8, 12))) return 'avif';
  return null;
}

function validateVideoAsset(raw: unknown, index: number): { ok: true; asset: PortableAsset } | { ok: false; error: string } {
  const label = `Video file ${index + 1}`;
  if (!isObj(raw)) return { ok: false, error: `${label} in this file is not valid.` };
  if (raw.kind !== 'video') return { ok: false, error: `${label} has an unsupported asset type. This version only supports video files.` };
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(id)) return { ok: false, error: `${label} has an invalid id.` };
  const rawName = typeof raw.name === 'string' ? raw.name.replace(/[\\/]/g, '_').trim() : '';
  const ext = /\.([A-Za-z0-9]+)$/.exec(rawName)?.[1]?.toLowerCase() ?? '';
  if (!['mp4', 'webm', 'mov'].includes(ext)) {
    return { ok: false, error: `${label} (${rawName || 'unnamed'}) is not an MP4, WebM or MOV video.` };
  }
  const expectedType = videoMimeTypeForName(rawName)!;
  const rawType = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : '';
  if (rawType && !/^video\/(mp4|webm|quicktime)$/.test(rawType)) {
    return { ok: false, error: `${label} (${rawName}) has an unsupported video type.` };
  }
  if (rawType && rawType !== expectedType) {
    return { ok: false, error: `${label} (${rawName}) is labelled ${rawType}, which does not match its .${ext} filename.` };
  }
  const bytes = decodeBase64Strict(raw.dataBase64, Math.ceil(MAX_VIDEO_BYTES * 1.38));
  if (!bytes) return { ok: false, error: `${label} (${rawName}) is not valid base64 video data.` };
  if (bytes.length === 0) return { ok: false, error: `${label} (${rawName}) is empty.` };
  if (bytes.length > MAX_VIDEO_BYTES) return { ok: false, error: `${label} (${rawName}) is larger than 48 MB.` };
  const container = sniffVideoContainer(bytes);
  if (!container) return { ok: false, error: `${label} (${rawName}) is not a readable MP4, WebM or MOV video.` };
  if (ext === 'webm' && container !== 'webm') return { ok: false, error: `${label} (${rawName}) is named .webm but does not contain a WebM video.` };
  if (ext !== 'webm' && container !== 'mp4') return { ok: false, error: `${label} (${rawName}) is named .${ext} but does not contain an MP4 or MOV video.` };
  // Keep the validated extension when shortening a long filename.
  const stem = rawName.slice(0, rawName.length - ext.length - 1).slice(0, 160 - ext.length - 1);
  const storedName = `${stem || 'video'}.${ext}`;
  return {
    ok: true,
    asset: {
      id,
      kind: 'video',
      name: storedName,
      type: expectedType,
      dataBase64: String(raw.dataBase64).replace(/\s+/g, ''),
      bytes: bytes.length,
    },
  };
}

/** Validate every asset in a portable file before anything is stored or used. */
export function validatePortableAssets(raw: unknown): { ok: true; assets: PortableAsset[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, assets: [] };
  if (!Array.isArray(raw)) return { ok: false, error: 'The assets section of this file is not valid.' };
  if (raw.length > MAX_PORTABLE_VIDEOS) return { ok: false, error: `This file contains too many video files (max ${MAX_PORTABLE_VIDEOS}).` };
  const assets: PortableAsset[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const res = validateVideoAsset(raw[i], i);
    if (!res.ok) return res;
    if (seen.has(res.asset.id)) return { ok: false, error: `This file contains two video files with the same id (${res.asset.id}).` };
    seen.add(res.asset.id);
    assets.push(res.asset);
  }
  return { ok: true, assets };
}

function checkImageDataUrl(value: string, where: string, asPoster: boolean): string | null {
  if (!value.startsWith('data:image/')) return `${where} must be embedded in the file. Remote and local image files are not portable.`;
  const m = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);base64,([\s\S]+)$/i.exec(value.trim());
  if (!m) return `${where} is not a valid embedded image.`;
  const kind = m[1].toLowerCase();
  const limit = asPoster ? POSTER_CHARS : MAX_EMBEDDED_IMAGE_CHARS;
  if (value.length > limit) return `${where} is too large.`;
  if (kind === 'svg+xml') {
    const bytes = decodeBase64Strict(m[2]);
    if (!bytes) return `${where} is not valid base64 image data.`;
    let text = '';
    try {
      text = new TextDecoder().decode(bytes);
    } catch {
      return `${where} is not a readable SVG image.`;
    }
    if (/<script\b|javascript:|<foreignObject\b|\son[a-z]+\s*=/i.test(text)) return `${where} contains unsafe SVG content.`;
    return null;
  }
  const bytes = decodeBase64Strict(m[2]);
  if (!bytes || bytes.length === 0) return `${where} is not valid base64 image data.`;
  const sniffed = sniffImageType(bytes);
  const expected = kind === 'jpg' ? 'jpeg' : kind;
  if (!sniffed || sniffed !== expected) return `${where} is not a readable ${kind.toUpperCase()} image.`;
  return null;
}

function checkBackgroundAssets(bg: unknown, where: string, refs: Set<string>): string | null {
  if (!isObj(bg)) return null;
  const img = isObj(bg.image) ? bg.image : null;
  const vid = isObj(bg.video) ? bg.video : null;
  if (img && typeof img.src === 'string' && img.src.trim()) {
    const src = img.src.trim();
    if (src.startsWith('asset://')) return `${where} uses a local image file, which a portable design file cannot carry. Replace it with an embedded image.`;
    const problem = checkImageDataUrl(src, `${where} image`, false);
    if (problem) return problem;
  }
  if (vid) {
    if (typeof vid.poster === 'string' && vid.poster.trim()) {
      const poster = vid.poster.trim();
      if (!poster.startsWith('data:image/')) return `${where} video poster is not an embedded image.`;
      const problem = checkImageDataUrl(poster, `${where} video poster`, true);
      if (problem) return problem;
    }
    if (typeof vid.src === 'string' && vid.src.trim()) {
      const src = vid.src.trim();
      if (src.startsWith('data:video/')) {
        // validateDesign keeps inline video below 4,000,000 characters; anything longer would be cut.
        if (src.length > MAX_EMBEDDED_VIDEO_CHARS) {
          return `${where} has an embedded video that is too large. Export the design from the Library so the video is stored as a video file instead.`;
        }
        const m = /^data:video\/(mp4|webm);base64,([\s\S]+)$/i.exec(src);
        if (!m) return `${where} has an unsupported embedded video. Use an MP4 or WebM local video.`;
        const bytes = decodeBase64Strict(m[2], Math.ceil(MAX_VIDEO_BYTES * 1.38));
        if (!bytes || bytes.length === 0) return `${where} has invalid embedded video data.`;
        if (bytes.length > MAX_VIDEO_BYTES) return `${where} has an embedded video larger than 48 MB.`;
        const container = sniffVideoContainer(bytes);
        if (!container || (m[1].toLowerCase() === 'webm' ? container !== 'webm' : container !== 'mp4')) {
          return `${where} has an embedded video that does not match its type.`;
        }
      } else if (src.startsWith('asset://')) {
        const id = /^asset:\/\/([A-Za-z0-9._-]+)$/.exec(src)?.[1];
        if (!id) return `${where} has an invalid local video reference.`;
        refs.add(id);
      } else {
        return `${where} links to a remote video. A portable design file can only carry its own video files or an embedded video.`;
      }
    }
  }
  return null;
}

/** Check embedded media in one design and collect its local video references. */
export function inspectDesignMedia(design: unknown, label: string): { ok: true; refs: Set<string> } | { ok: false; error: string } {
  const refs = new Set<string>();
  if (!isObj(design)) return { ok: false, error: `${label} is not a valid design.` };
  const canvas = isObj(design.canvas) ? design.canvas : null;
  if (canvas) {
    const problem = checkBackgroundAssets(canvas.background, `${label} background`, refs);
    if (problem) return { ok: false, error: problem };
  }
  if (Array.isArray(design.variants)) {
    for (let i = 0; i < design.variants.length; i++) {
      const variant = design.variants[i];
      if (!isObj(variant)) continue;
      const problem = checkBackgroundAssets(variant.background, `${label} variant ${i + 1} background`, refs);
      if (problem) return { ok: false, error: problem };
    }
  }
  return { ok: true, refs };
}

/** Every unique `asset://` video id referenced by these designs (base and variants). */
export function findPortableAssetRefs(designs: Design[]): string[] {
  const out = new Set<string>();
  for (const design of designs) {
    const res = inspectDesignMedia(design, design.name || 'Design');
    if (!res.ok) throw new Error(res.error);
    res.refs.forEach((id) => out.add(id));
  }
  return Array.from(out);
}

/** Local video ids required by one design file, including variants. */
export function collectRefsFromUnknownDesigns(designs: unknown[]): Set<string> {
  const all = new Set<string>();
  designs.forEach((d, i) => {
    const res = inspectDesignMedia(d, `Design ${i + 1}`);
    if (res.ok) res.refs.forEach((id) => all.add(id));
  });
  return all;
}

function remapBackground(bg: unknown, map: Map<string, string>): { value: unknown; changed: boolean } {
  if (!isObj(bg)) return { value: bg, changed: false };
  const vid = isObj(bg.video) ? bg.video : null;
  if (!vid || typeof vid.src !== 'string') return { value: bg, changed: false };
  const m = /^asset:\/\/([A-Za-z0-9._-]+)$/.exec(vid.src.trim());
  if (!m) return { value: bg, changed: false };
  const nextId = map.get(m[1]);
  if (!nextId || nextId === m[1]) return { value: bg, changed: false };
  return {
    value: { ...bg, video: { ...vid, src: `asset://${nextId}`, assetId: nextId } },
    changed: true,
  };
}

/** Copy designs with local video references remapped to newly stored asset ids. */
export function remapPortableAssets(designs: Design[], map: Map<string, string>): Design[] {
  return designs.map((design) => {
    let changed = false;
    const bg = remapBackground(design.canvas.background, map);
    if (bg.changed) changed = true;
    const variants: DesignVariant[] | undefined = design.variants?.map((variant) => {
      const vbg = remapBackground(variant.background, map);
      if (!vbg.changed) return variant;
      changed = true;
      return { ...variant, background: vbg.value as typeof variant.background };
    });
    if (!changed) return design;
    return {
      ...design,
      canvas: { ...design.canvas, background: bg.value as Design['canvas']['background'] },
      ...(variants ? { variants } : {}),
    };
  });
}

/** Plain capacity error when an import would pass the honest library limit. */
export function libraryCapacityError(existingCustomDesigns: number, incoming: number): string | null {
  if (incoming <= 0) return null;
  if (existingCustomDesigns + incoming <= MAX_LIBRARY_DESIGNS) return null;
  const room = Math.max(0, MAX_LIBRARY_DESIGNS - existingCustomDesigns);
  return `Your library has ${existingCustomDesigns} of ${MAX_LIBRARY_DESIGNS} custom designs. This import adds ${incoming}. ${room === 0 ? 'Delete some designs' : `There is room for ${room} more`}, then try again. Built-in presets do not count.`;
}
