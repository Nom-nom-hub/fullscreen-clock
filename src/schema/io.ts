import { SCHEMA_VERSION } from './types';
import type { Design } from './types';
import { validateDesign } from './validate';
import { newId } from './defaults';
import { inheritDesignHourCycles } from '../clock/hourCycle';
import { checkShareEnvelope, type ShareInfo, type SharedPlaylist } from './share';
import {
  MAX_LIBRARY_DESIGNS,
  MAX_PORTABLE_FILE_BYTES,
  portableTextByteLength,
  inspectDesignMedia,
  libraryCapacityError,
  validatePortableAssets,
  type PortableAsset,
} from './portable';

export const APP_SIGNATURE = 'fullscreen-clock';

/** Collection inside a portable file. Optional designIds keep the chosen order; older files have none. */
export interface PortableCollection {
  id?: string;
  name: string;
  designIds?: string[];
  createdAt?: string;
}

export interface DesignExport {
  app: typeof APP_SIGNATURE;
  kind: 'design';
  schemaVersion: number;
  exportedAt: string;
  design: Design;
  /** Explicit hour-cycle choices were saved deliberately in 1.5.0 and must survive import. */
  formatPolicy?: 'preserve';
  /** Local video files used by this design, carried so the file works on another machine. */
  assets?: PortableAsset[];
  /** Collections that contain this design, filtered to this design. */
  collections?: PortableCollection[];
}

export interface DesignsExport {
  app: typeof APP_SIGNATURE;
  kind: 'designs';
  schemaVersion: number;
  exportedAt: string;
  designs: Design[];
  formatPolicy?: 'preserve';
  assets?: PortableAsset[];
  /** Collections with at least one exported design, filtered to the exported set. */
  collections?: PortableCollection[];
}

export interface BundleExport {
  app: typeof APP_SIGNATURE;
  kind: 'bundle';
  schemaVersion: number;
  exportedAt: string;
  designs: Design[];
  formatPolicy?: 'preserve';
  assets?: PortableAsset[];
  alarms?: unknown[];
  collections?: PortableCollection[];
  settings?: unknown;
}

export { MAX_LIBRARY_DESIGNS, MAX_PORTABLE_FILE_BYTES, libraryCapacityError };
export type { PortableAsset };

/** Import never executes code: it is strictly JSON.parse + schema validation. */
export function parseJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof text !== 'string') return { ok: false, error: 'File is empty.' };
  if (portableTextByteLength(text) > MAX_PORTABLE_FILE_BYTES) return { ok: false, error: 'File is too large (max 72 MB).' };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false, error: 'This is not valid JSON.' };
  }
}

export type ImportResult =
  | { ok: true; kind: 'design' | 'designs'; designs: Design[]; assets: PortableAsset[]; collections: PortableCollection[]; warnings: string[]; share?: ShareInfo; playlist?: SharedPlaylist }
  | { ok: true; kind: 'bundle'; designs: Design[]; assets: PortableAsset[]; collections: PortableCollection[]; bundle: BundleExport; warnings: string[]; share?: ShareInfo; playlist?: SharedPlaylist }
  | { ok: false; error: string; warnings: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validate portable collection names and member lists before anything changes. */
function validateCollections(raw: unknown): { ok: true; collections: PortableCollection[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'The collections section of this file is not valid.' };
  if (raw.length > 500) return { ok: false, error: 'This file contains too many collections.' };
  const collections: PortableCollection[] = [];
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (!isObj(c) || typeof c.name !== 'string' || !c.name.trim()) return { ok: false, error: `Collection ${i + 1} in this file is not valid.` };
    if (c.name.trim().length > 60) return { ok: false, error: `Collection ${i + 1} has a name that is too long.` };
    if (c.designIds !== undefined && (!Array.isArray(c.designIds) || c.designIds.some((id) => typeof id !== 'string'))) {
      return { ok: false, error: `Collection ${i + 1} in this file has an invalid design list.` };
    }
    collections.push({
      ...(typeof c.id === 'string' && c.id.trim() ? { id: c.id.trim().slice(0, 120) } : {}),
      name: c.name.trim().slice(0, 60),
      ...(Array.isArray(c.designIds) ? { designIds: c.designIds as string[] } : {}),
      ...(typeof c.createdAt === 'string' && c.createdAt.trim() ? { createdAt: c.createdAt.trim().slice(0, 40) } : {}),
    });
  }
  return { ok: true, collections };
}

/** Check collections and alarms before any asset is stored or design is added. */
function validateBundleExtras(obj: Record<string, unknown>): string | null {
  if (obj.alarms !== undefined) {
    if (!Array.isArray(obj.alarms)) return 'The alarms section of this backup is not valid.';
    for (let i = 0; i < obj.alarms.length; i++) {
      const a = obj.alarms[i];
      if (!isObj(a)) return `Alarm ${i + 1} in this backup is not valid.`;
      if (typeof a.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)) return `Alarm ${i + 1} in this backup has an invalid time.`;
      if (a.label !== undefined && typeof a.label !== 'string') return `Alarm ${i + 1} in this backup has an invalid label.`;
      if (a.days !== undefined && (!Array.isArray(a.days) || a.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6))) {
        return `Alarm ${i + 1} in this backup has an invalid day list.`;
      }
      if (a.sound !== undefined && !['chime', 'beep', 'none'].includes(String(a.sound))) {
        return `Alarm ${i + 1} in this backup has an unsupported sound.`;
      }
    }
  }
  return null;
}

/**
 * Parse and strictly validate a design export, design-set export, backup bundle or raw design.
 * All-or-nothing: if any design, embedded image or video asset is broken, the whole file is rejected
 * before the store or asset storage is changed.
 */
export function importDesignText(text: string, opts: { requireShare?: boolean } = {}): ImportResult {
  const parsed = parseJson(text);
  if (!parsed.ok) return { ok: false, error: parsed.error, warnings: [] };
  const value = parsed.value;
  if (!isObj(value)) return { ok: false, error: 'File does not contain a design or design set.', warnings: [] };
  const obj = value;

  // Envelope checks first, so a plugin package, a foreign file or a future file gets a specific plain error.
  if (obj.app !== undefined && obj.app !== APP_SIGNATURE) {
    const shareLike = !!opts.requireShare || obj.format !== undefined || obj.checksum !== undefined;
    return { ok: false, error: shareLike ? 'This is not a Fullscreen Clock .fsc share file.' : 'This JSON file is not a Fullscreen Clock export.', warnings: [] };
  }
  const shareCheck = checkShareEnvelope(obj, !!opts.requireShare);
  if (!shareCheck.ok) return { ok: false, error: shareCheck.error, warnings: [] };
  const share = shareCheck.info ?? undefined;
  if (obj.schemaVersion !== undefined) {
    const version = Number(obj.schemaVersion);
    if (!Number.isFinite(version) || version > SCHEMA_VERSION) {
      return {
        ok: false,
        error: `This file uses schema version ${String(obj.schemaVersion)}. This version of Fullscreen Clock supports version ${SCHEMA_VERSION}. Update the app, then import it again.`,
        warnings: [],
      };
    }
  }
  const rawKind = obj.kind === undefined ? null : String(obj.kind);
  if (rawKind !== null && !['design', 'designs', 'bundle', 'collection', 'playlist'].includes(rawKind)) {
    if (rawKind === 'plugin') {
      return { ok: false, error: 'This is a marketplace plugin package, not a design file. Install it from the Marketplace.', warnings: [] };
    }
    return { ok: false, error: 'Unsupported file type. Import a Fullscreen Clock design, design set, collection, playlist or backup file.', warnings: [] };
  }

  const isSet = rawKind === 'designs' || rawKind === 'bundle' || rawKind === 'collection' || rawKind === 'playlist' || Array.isArray(obj.designs);
  let rawDesigns: unknown[];
  let kind: 'design' | 'designs' | 'bundle';
  if (isSet) {
    if (!Array.isArray(obj.designs)) return { ok: false, error: 'This file has no designs list.', warnings: [] };
    rawDesigns = obj.designs;
    kind = rawKind === 'bundle' ? 'bundle' : 'designs';
  } else {
    kind = 'design';
    rawDesigns = [rawKind === 'design' && obj.design !== undefined ? obj.design : value];
  }
  if (rawDesigns.length === 0) return { ok: false, error: 'This file does not contain any designs.', warnings: [] };
  if (rawDesigns.length > MAX_LIBRARY_DESIGNS) {
    return {
      ok: false,
      error: `This file has ${rawDesigns.length} designs. Import at most ${MAX_LIBRARY_DESIGNS} designs at a time.`,
      warnings: [],
    };
  }

  let collections: PortableCollection[] = [];
  if (obj.collections !== undefined) {
    const colRes = validateCollections(obj.collections);
    if (!colRes.ok) return { ok: false, error: colRes.error, warnings: [] };
    collections = colRes.collections;
  }
  // A collection share carries one explicit collection section; fall back to it when needed.
  if (rawKind === 'collection' && collections.length === 0 && isObj(obj.collection)) {
    const colRes = validateCollections([obj.collection]);
    if (!colRes.ok) return { ok: false, error: colRes.error, warnings: [] };
    collections = colRes.collections;
  }
  if (kind === 'bundle') {
    const problem = validateBundleExtras(obj);
    if (problem) return { ok: false, error: problem, warnings: [] };
  }

  // Validate the asset pack before touching any design.
  const assetRes = validatePortableAssets(obj.assets);
  if (!assetRes.ok) return { ok: false, error: assetRes.error, warnings: [] };
  const assets = assetRes.assets;
  const assetIds = new Set(assets.map((a) => a.id));

  const preserveOwnFormats = obj.formatPolicy === 'preserve';
  const designs: Design[] = [];
  const warnings: string[] = [];
  const seenDesignIds = new Set<string>();
  for (let i = 0; i < rawDesigns.length; i++) {
    const raw = rawDesigns[i];
    const label = `Design ${i + 1}`;
    if (!isObj(raw)) return { ok: false, error: `${label} in this file is not a valid design.`, warnings: [] };
    const name = typeof raw.name === 'string' && raw.name.trim() ? ` “${raw.name.trim().slice(0, 60)}”` : '';
    if (!Array.isArray(raw.elements)) {
      return { ok: false, error: `${label}${name} is broken: its elements list is missing or not a list.`, warnings: [] };
    }
    const res = validateDesign(raw);
    if (!res.ok || !res.design) {
      return { ok: false, error: `${label}${name}: ${res.errors.join(' ') || 'Invalid design.'}`, warnings: [] };
    }
    if (res.warnings.length > 0) {
      return { ok: false, error: `${label}${name} is broken: ${res.warnings.join(' ')}`, warnings: [] };
    }
    const media = inspectDesignMedia(raw, `${label}${name}`);
    if (!media.ok) return { ok: false, error: media.error, warnings: [] };
    for (const id of media.refs) {
      if (!assetIds.has(id)) {
        return {
          ok: false,
          error: `${label}${name} uses a video file that is not in this file. Export the design again from the Library so its video is included.`,
          warnings: [],
        };
      }
    }
    // Files exported before 1.5.0 stored fixed 24-hour values that silently overrode Settings.
    // New exports mark formatPolicy: 'preserve' so a deliberate own format stays.
    let design = preserveOwnFormats ? res.design : inheritDesignHourCycles(res.design);
    design.origin = 'imported';
    if (seenDesignIds.has(design.id)) design.id = newId('design');
    seenDesignIds.add(design.id);
    designs.push(design);
    warnings.push(...res.warnings);
  }

  const referenced = new Set<string>();
  for (const d of designs) {
    const media = inspectDesignMedia(d, d.name);
    if (media.ok) media.refs.forEach((id) => referenced.add(id));
  }
  const usedAssets = assets.filter((a) => referenced.has(a.id));

  if (kind === 'bundle') {
    const bundle = value as unknown as BundleExport;
    return {
      ok: true,
      kind: 'bundle',
      designs,
      assets: usedAssets,
      collections,
      bundle: { ...bundle, designs, assets: usedAssets, collections },
      warnings,
      ...(share ? { share } : {}),
    };
  }
  return {
    ok: true,
    kind,
    designs,
    assets: usedAssets,
    collections,
    warnings,
    ...(share ? { share } : {}),
    ...(share?.playlist ? { playlist: share.playlist } : {}),
  };
}

export function exportDesign(design: Design, assets: PortableAsset[] = [], collections: PortableCollection[] = []): string {
  const payload: DesignExport = {
    app: APP_SIGNATURE,
    kind: 'design',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    design,
    formatPolicy: 'preserve',
    ...(assets.length ? { assets } : {}),
    ...(collections.length ? { collections } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

/** Export one or more designs as one portable file. */
export function exportDesigns(designs: Design[], assets: PortableAsset[] = [], collections: PortableCollection[] = []): string {
  const payload: DesignsExport = {
    app: APP_SIGNATURE,
    kind: 'designs',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    designs,
    formatPolicy: 'preserve',
    ...(assets.length ? { assets } : {}),
    ...(collections.length ? { collections } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export function exportBundle(bundle: Omit<BundleExport, 'app' | 'kind' | 'schemaVersion' | 'exportedAt'>): string {
  const payload: BundleExport = {
    app: APP_SIGNATURE,
    kind: 'bundle',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    formatPolicy: 'preserve',
    ...bundle,
  };
  return JSON.stringify(payload, null, 2);
}

export function safeFileName(name: string, ext: string): string {
  const base = name.replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'design';
  return `${base}.${ext}`;
}

export function downloadText(filename: string, text: string, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
