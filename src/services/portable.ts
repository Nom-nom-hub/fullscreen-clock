import type { Design } from '../schema/types';
import { exportBundle, exportDesign, exportDesigns, importDesignText, libraryCapacityError, MAX_PORTABLE_FILE_BYTES, type PortableAsset } from '../schema/io';
import { findPortableAssetRefs, remapPortableAssets } from '../schema/portable';
import { readVideoAssetForPortableExport, removeStoredPortableVideo, storePortableVideoAsset } from './videoBackground';
import { appStore, type AppStore } from '../store/appStore';

export interface PortableExportResult {
  text: string;
  warnings: string[];
  assetCount: number;
}

type ExportKind = 'design' | 'designs' | 'bundle';

async function collectAssets(designs: Design[]): Promise<{ assets: PortableAsset[]; warnings: string[] }> {
  const refs = findPortableAssetRefs(designs);
  const assets: PortableAsset[] = [];
  const warnings: string[] = [];
  for (const id of refs) {
    let found: { name: string; type: string; dataBase64: string } | null;
    try {
      found = await readVideoAssetForPortableExport(id);
    } catch (e) {
      throw new Error((e as Error).message || 'A video file could not be read.');
    }
    if (!found) {
      throw new Error('A design uses a video file that is missing on this device. Restore or replace the video in Studio, then export again.');
    }
    assets.push({ id, kind: 'video', name: found.name, type: found.type, dataBase64: found.dataBase64, bytes: 0 });
  }
  return { assets, warnings };
}

async function buildText(
  designs: Design[],
  kind: ExportKind,
  extra: { alarms?: unknown[]; collections?: unknown[]; settings?: unknown } = {},
): Promise<PortableExportResult> {
  const { assets, warnings } = await collectAssets(designs);
  let text: string;
  if (kind === 'design') text = exportDesign(designs[0], assets);
  else if (kind === 'designs') text = exportDesigns(designs, assets);
  else text = exportBundle({ designs, assets, ...extra });
  if (text.length > MAX_PORTABLE_FILE_BYTES) {
    throw new Error('This export would be larger than 72 MB. Remove some videos or export fewer designs at once.');
  }
  return { text, warnings, assetCount: assets.length };
}

/** One design, as one portable file that includes its local video files. */
export async function exportPortableDesign(design: Design): Promise<PortableExportResult> {
  return buildText([design], 'design');
}

/** A chosen set of designs, as one portable file that includes their local video files. */
export async function exportPortableDesigns(designs: Design[]): Promise<PortableExportResult> {
  if (designs.length === 0) throw new Error('Choose at least one design to export.');
  return buildText(designs, 'designs');
}

/** Full backup bundle (designs, alarms, collections, settings) with local video files included. */
export async function exportPortableBundle(designs: Design[], extra: { alarms?: unknown[]; collections?: unknown[]; settings?: unknown }): Promise<PortableExportResult> {
  return buildText(designs, 'bundle', extra);
}

export interface PortableImportOutcome {
  added: Design[];
  kind: 'design' | 'designs' | 'bundle';
  extras: number;
  warnings: string[];
}

function errorText(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return message && message !== 'undefined' ? message : 'The file could not be imported.';
}

/**
 * Validate the whole file, store its video files under fresh local ids, remap references and only
 * then add the designs to the library. On any failure, newly stored video files are removed and
 * the library is unchanged.
 */
export async function importPortableText(text: string, store: AppStore = appStore): Promise<PortableImportOutcome> {
  const res = importDesignText(text);
  if (!res.ok) throw new Error(res.error);

  const existingCustom = store.state.designs.filter((d) => d.origin !== 'builtin').length;
  const capacity = libraryCapacityError(existingCustom, res.designs.length);
  if (capacity) throw new Error(capacity);

  const map = new Map<string, string>();
  const stored: string[] = [];
  try {
    for (const asset of res.assets) {
      const saved = await storePortableVideoAsset(asset);
      map.set(asset.id, saved.id);
      stored.push(saved.id);
    }
  } catch (e) {
    for (const id of stored) await removeStoredPortableVideo(id);
    throw new Error(`The video files could not be saved: ${errorText(e)} Nothing was imported.`);
  }

  const remapped = remapPortableAssets(res.designs, map);
  const added = store.importDesigns(remapped, res.kind === 'bundle');

  let extras = 0;
  if (res.kind === 'bundle') {
    const b = res.bundle;
    if (Array.isArray(b.collections)) {
      for (const c of b.collections as { name?: string; designIds?: string[] }[]) {
        if (c && typeof c.name === 'string') {
          const col = store.createCollection(c.name);
          extras++;
          const ids = added.map((d) => d.id);
          ids.forEach((id) => store.toggleInCollection(col.id, id));
        }
      }
    }
    if (Array.isArray(b.alarms)) {
      for (const a of b.alarms as { time?: string; label?: string; days?: number[]; sound?: string }[]) {
        if (a && typeof a.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)) {
          store.addAlarm({
            time: a.time,
            label: a.label || 'Alarm',
            days: Array.isArray(a.days) ? a.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [],
            sound: a.sound === 'beep' || a.sound === 'none' ? a.sound : 'chime',
          });
          extras++;
        }
      }
    }
  }

  return { added, kind: res.kind, extras, warnings: res.warnings };
}
