import { SCHEMA_VERSION } from './types';
import type { Design } from './types';
import { validateDesign } from './validate';
import { newId } from './defaults';
import { inheritDesignHourCycles } from '../clock/hourCycle';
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
}

export interface DesignsExport {
  app: typeof APP_SIGNATURE;
  kind: 'designs';
  schemaVersion: number;
  exportedAt: string;
  designs: Design[];
  formatPolicy?: 'preserve';
  assets?: PortableAsset[];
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
  collections?: unknown[];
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
  | { ok: true; kind: 'design' | 'designs'; designs: Design[]; assets: PortableAsset[]; warnings: string[] }
  | { ok: true; kind: 'bundle'; designs: Design[]; assets: PortableAsset[]; bundle: BundleExport; warnings: string[] }
  | { ok: false; error: string; warnings: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Check bundle collections and alarms before any asset is stored or design is added. */
function validateBundleExtras(obj: Record<string, unknown>): string | null {
  if (obj.collections !== undefined) {
    if (!Array.isArray(obj.collections)) return 'The collections section of this backup is not valid.';
    for (let i = 0; i < obj.collections.length; i++) {
      const c = obj.collections[i];
      if (!isObj(c) || typeof c.name !== 'string' || !c.name.trim()) return `Collection ${i + 1} in this backup is not valid.`;
      if (c.designIds !== undefined && (!Array.isArray(c.designIds) || c.designIds.some((id) => typeof id !== 'string'))) {
        return `Collection ${i + 1} in this backup has an invalid design list.`;
      }
    }
  }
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
export function importDesignText(text: string): ImportResult {
  const parsed = parseJson(text);
  if (!parsed.ok) return { ok: false, error: parsed.error, warnings: [] };
  const value = parsed.value;
  if (!isObj(value)) return { ok: false, error: 'File does not contain a design or design set.', warnings: [] };
  const obj = value;

  // Envelope checks first, so a plugin package or a future file gets a specific plain error.
  if (obj.app !== undefined && obj.app !== APP_SIGNATURE) {
    return { ok: false, error: 'This JSON file is not a Fullscreen Clock export.', warnings: [] };
  }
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
  if (rawKind !== null && !['design', 'designs', 'bundle'].includes(rawKind)) {
    if (rawKind === 'plugin') {
      return { ok: false, error: 'This is a marketplace plugin package, not a design file. Install it from the Marketplace.', warnings: [] };
    }
    return { ok: false, error: 'Unsupported file type. Import a Fullscreen Clock design, design set or backup file.', warnings: [] };
  }

  const isSet = rawKind === 'designs' || rawKind === 'bundle' || Array.isArray(obj.designs);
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
      bundle: { ...bundle, designs, assets: usedAssets },
      warnings,
    };
  }
  return { ok: true, kind, designs, assets: usedAssets, warnings };
}

export function exportDesign(design: Design, assets: PortableAsset[] = []): string {
  const payload: DesignExport = {
    app: APP_SIGNATURE,
    kind: 'design',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    design,
    formatPolicy: 'preserve',
    ...(assets.length ? { assets } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

/** Export one or more designs as one portable file. */
export function exportDesigns(designs: Design[], assets: PortableAsset[] = []): string {
  const payload: DesignsExport = {
    app: APP_SIGNATURE,
    kind: 'designs',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    designs,
    formatPolicy: 'preserve',
    ...(assets.length ? { assets } : {}),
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
