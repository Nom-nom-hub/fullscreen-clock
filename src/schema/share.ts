/**
 * One-file `.fsc` sharing format for a design, a collection or a whole monitor playlist.
 *
 * An `.fsc` file is plain JSON: no code, no scripts and no remote fetches on import.
 * It carries a clear name, the app version, the design schema version and a SHA-256
 * checksum over the canonical envelope. Unknown fields are ignored on import.
 */
import packageInfo from '../../package.json';
import type { Design, DesignPlaylist } from './types';
import { SCHEMA_VERSION } from './types';
import type { PortableAsset } from './portable';

export { SCHEMA_VERSION };

export const SHARE_FORMAT = 'fsc' as const;
export const SHARE_FORMAT_VERSION = 1 as const;
export const APP_VERSION = packageInfo.version;
export const SHARE_EXTENSION = 'fsc';

export type ShareKind = 'design' | 'collection' | 'playlist';

export interface SharedPlaylist {
  name: string;
  shape: 'rotate' | 'day';
  rotateMinutes: number;
  dayWindows: { designId: string; start: string; end: string }[];
  designIds: string[];
}

export interface SharedCollection {
  name: string;
  designIds: string[];
}

export interface FscEnvelope {
  app: 'fullscreen-clock';
  format: typeof SHARE_FORMAT;
  formatVersion: typeof SHARE_FORMAT_VERSION;
  appVersion: string;
  kind: ShareKind;
  name: string;
  schemaVersion: number;
  exportedAt: string;
  checksum: string;
  formatPolicy: 'preserve';
  design?: Design;
  designs?: Design[];
  collections?: { name: string; designIds?: string[]; createdAt?: string }[];
  collection?: SharedCollection;
  playlist?: SharedPlaylist;
  assets?: PortableAsset[];
}

export interface ShareInfo {
  kind: ShareKind;
  name: string;
  appVersion: string;
  formatVersion: number;
  schemaVersion: number;
  checksum: string;
  playlist?: SharedPlaylist;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/* ------------------------------- SHA-256 ------------------------------- */

const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const ror = (x: number, n: number) => (x >>> n) | (x << (32 - n));

/** Pure TypeScript SHA-256, so checksums work in browsers, desktop webviews and tests. */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLength = bytes.length * 8;
  const paddedLength = (((bytes.length + 9 + 63) >> 6) << 6);
  const data = new Uint8Array(paddedLength);
  data.set(bytes);
  data[bytes.length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);

  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA_K[i] + w[i]) >>> 0;
      const S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  return Array.from(h, (n) => n.toString(16).padStart(8, '0')).join('');
}

/** Deterministic JSON with sorted object keys, used only for the checksum. */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Checksum string for an envelope object without its `checksum` property. */
export function checksumForEnvelope(envelopeWithoutChecksum: Record<string, unknown>): string {
  return `sha256:${sha256Hex(canonicalJson(envelopeWithoutChecksum))}`;
}

function sealEnvelope(partial: Omit<FscEnvelope, 'app' | 'format' | 'formatVersion' | 'appVersion' | 'schemaVersion' | 'exportedAt' | 'checksum' | 'formatPolicy'>): string {
  const base: Omit<FscEnvelope, 'checksum'> = {
    app: 'fullscreen-clock',
    format: SHARE_FORMAT,
    formatVersion: SHARE_FORMAT_VERSION,
    appVersion: APP_VERSION,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    formatPolicy: 'preserve',
    ...partial,
  };
  const checksum = checksumForEnvelope(base as unknown as Record<string, unknown>);
  const envelope: FscEnvelope = { ...base, checksum };
  return JSON.stringify(envelope, null, 2);
}

export function exportShareDesign(design: Design, assets: PortableAsset[] = [], collections: FscEnvelope['collections'] = []): string {
  return sealEnvelope({
    kind: 'design',
    name: design.name,
    design,
    ...(collections.length ? { collections } : {}),
    ...(assets.length ? { assets } : {}),
  });
}

export function exportShareCollection(name: string, designs: Design[], assets: PortableAsset[] = [], collectionDesignIds?: string[]): string {
  const ids = new Set(designs.map((d) => d.id));
  const designIds = (collectionDesignIds ?? designs.map((d) => d.id)).filter((id) => ids.has(id));
  return sealEnvelope({
    kind: 'collection',
    name,
    designs,
    collection: { name, designIds },
    collections: [{ name, designIds }],
    ...(assets.length ? { assets } : {}),
  });
}

export function exportSharePlaylist(playlist: Pick<DesignPlaylist, 'name' | 'shape' | 'rotateMinutes' | 'dayWindows' | 'designIds'>, designs: Design[], assets: PortableAsset[] = []): string {
  const ids = new Set(designs.map((d) => d.id));
  const designIds = playlist.designIds.filter((id) => ids.has(id));
  const dayWindows = playlist.dayWindows
    .filter((w) => ids.has(w.designId))
    .map((w) => ({ designId: w.designId, start: w.start, end: w.end }));
  return sealEnvelope({
    kind: 'playlist',
    name: playlist.name,
    designs,
    playlist: {
      name: playlist.name,
      shape: playlist.shape === 'day' ? 'day' : 'rotate',
      rotateMinutes: playlist.rotateMinutes,
      dayWindows,
      designIds,
    },
    ...(assets.length ? { assets } : {}),
  });
}

/** File name for an `.fsc` share, based on its visible name. */
export function shareFileName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 _-]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60)
    .replace(/^[-_]+|[-_]+$/g, '')
    .toLowerCase();
  return `${slug || 'fullscreen-clock-share'}.fsc`;
}

const CLOCK_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ROTATE_MINUTES = [1, 5, 10, 15, 30, 60];

export type ShareCheck = { ok: true; info: ShareInfo | null } | { ok: false; error: string };

/**
 * Validate the `.fsc` envelope before schema/design checks run.
 * Plain JSON exports from older versions stay accepted unless a caller requires a share file.
 */
export function checkShareEnvelope(obj: Record<string, unknown>, requireShare = false): ShareCheck {
  const looksFsc = obj.format !== undefined || obj.formatVersion !== undefined || obj.checksum !== undefined
    || obj.kind === 'collection' || obj.kind === 'playlist';
  if (!looksFsc && !requireShare) return { ok: true, info: null };

  if (obj.app !== undefined && obj.app !== 'fullscreen-clock') {
    return { ok: false, error: 'This is not a Fullscreen Clock .fsc share file.' };
  }
  if (obj.format !== SHARE_FORMAT || typeof obj.formatVersion !== 'number') {
    return { ok: false, error: 'This is not a Fullscreen Clock .fsc share file.' };
  }
  if (!Number.isInteger(obj.formatVersion) || obj.formatVersion < 1) {
    return { ok: false, error: 'This .fsc file is damaged: its share format version is missing or not valid.' };
  }
  if (obj.formatVersion > SHARE_FORMAT_VERSION) {
    return {
      ok: false,
      error: `This .fsc file uses a newer share format (version ${obj.formatVersion}). Update Fullscreen Clock, then try again.`,
    };
  }
  if (typeof obj.checksum !== 'string' || !/^sha256:[0-9a-f]{64}$/i.test(obj.checksum)) {
    return { ok: false, error: 'This .fsc file is damaged: its checksum is missing. Ask for a fresh copy.' };
  }
  const rawVersion = Number(obj.schemaVersion);
  if (!Number.isFinite(rawVersion) || rawVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `This file uses schema version ${String(obj.schemaVersion)}. This version of Fullscreen Clock supports version ${SCHEMA_VERSION}. Update the app, then import it again.`,
    };
  }
  if (obj.kind !== 'design' && obj.kind !== 'collection' && obj.kind !== 'playlist') {
    return { ok: false, error: 'Unsupported .fsc share type. Share a design, a collection or a playlist.' };
  }
  if (typeof obj.name !== 'string' || !obj.name.trim() || obj.name.length > 80) {
    return { ok: false, error: 'This .fsc file is damaged: its name is missing or too long.' };
  }
  if (typeof obj.appVersion !== 'string' || !obj.appVersion.trim()) {
    return { ok: false, error: 'This .fsc file is damaged: its app version is missing.' };
  }
  if (obj.kind === 'design' && !isObj(obj.design)) {
    return { ok: false, error: 'This .fsc design file has no design in it.' };
  }
  if ((obj.kind === 'collection' || obj.kind === 'playlist') && !Array.isArray(obj.designs)) {
    return { ok: false, error: `This .fsc ${obj.kind} file has no designs list.` };
  }
  let playlist: SharedPlaylist | undefined;
  if (obj.kind === 'playlist') {
    const p = obj.playlist;
    if (!isObj(p)) return { ok: false, error: 'This .fsc playlist file has no playlist details.' };
    if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 60) {
      return { ok: false, error: 'This .fsc playlist file has an invalid playlist name.' };
    }
    if (p.shape !== 'rotate' && p.shape !== 'day') {
      return { ok: false, error: 'This .fsc playlist file has an invalid playlist shape.' };
    }
    if (typeof p.rotateMinutes !== 'number' || !ROTATE_MINUTES.includes(p.rotateMinutes)) {
      return { ok: false, error: 'This .fsc playlist file has an invalid rotation interval.' };
    }
    if (!Array.isArray(p.designIds) || p.designIds.some((id) => typeof id !== 'string')) {
      return { ok: false, error: 'This .fsc playlist file has an invalid design list.' };
    }
    if (!Array.isArray(p.dayWindows)) return { ok: false, error: 'This .fsc playlist file has invalid day windows.' };
    for (const w of p.dayWindows) {
      if (!isObj(w) || typeof w.designId !== 'string' || typeof w.start !== 'string' || typeof w.end !== 'string'
        || !CLOCK_RE.test(w.start) || (w.end !== '00:00' && !CLOCK_RE.test(w.end))) {
        return { ok: false, error: 'This .fsc playlist file has an invalid day window.' };
      }
    }
    playlist = {
      name: p.name.trim(),
      shape: p.shape,
      rotateMinutes: p.rotateMinutes,
      dayWindows: p.dayWindows.map((w) => ({ designId: (w as Record<string, unknown>).designId as string, start: (w as Record<string, unknown>).start as string, end: (w as Record<string, unknown>).end as string })),
      designIds: p.designIds as string[],
    };
  }
  if (obj.kind === 'collection') {
    const c = isObj(obj.collection) ? obj.collection : Array.isArray(obj.collections) && isObj(obj.collections[0]) ? obj.collections[0] : null;
    if (!c || typeof c.name !== 'string' || !c.name.trim()) {
      return { ok: false, error: 'This .fsc collection file has no collection name.' };
    }
  }

  // Verify the checksum over every field except `checksum`.
  const withoutChecksum: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) if (key !== 'checksum') withoutChecksum[key] = obj[key];
  const expected = checksumForEnvelope(withoutChecksum);
  if (expected.toLowerCase() !== obj.checksum.toLowerCase()) {
    return {
      ok: false,
      error: 'This .fsc file is damaged or was changed after it was shared (checksum mismatch). Ask for a fresh copy.',
    };
  }

  return {
    ok: true,
    info: {
      kind: obj.kind,
      name: obj.name.trim(),
      appVersion: obj.appVersion,
      formatVersion: obj.formatVersion,
      schemaVersion: rawVersion,
      checksum: obj.checksum,
      ...(playlist ? { playlist } : {}),
    },
  };
}
