import type { Design } from '../schema/types';
import { exportBundle, exportDesign, exportDesigns, importDesignText, libraryCapacityError, MAX_LIBRARY_DESIGNS, MAX_PORTABLE_FILE_BYTES, type PortableAsset } from '../schema/io';
import { base64DecodedLength, findPortableAssetRefs, MAX_PORTABLE_VIDEOS, portableTextByteLength, remapPortableAssets, videoMimeTypeForName } from '../schema/portable';
import { readVideoAssetForPortableExport, releasePortableVideoGuard, removeStoredPortableVideo, storePortableVideoAsset } from './videoBackground';
import { appStore, type AppStore } from '../store/appStore';

export interface PortableExportResult {
  text: string;
  warnings: string[];
  assetCount: number;
}

type ExportKind = 'design' | 'designs' | 'bundle';

async function collectAssets(designs: Design[]): Promise<{ assets: PortableAsset[]; warnings: string[] }> {
  const refs = findPortableAssetRefs(designs);
  if (refs.length > MAX_PORTABLE_VIDEOS) {
    throw new Error(`This export uses ${refs.length} video files. A portable file can carry at most ${MAX_PORTABLE_VIDEOS}. Export fewer designs at once.`);
  }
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
    const type = videoMimeTypeForName(found.name) ?? found.type;
    assets.push({ id, kind: 'video', name: found.name, type, dataBase64: found.dataBase64, bytes: base64DecodedLength(found.dataBase64) });
  }
  return { assets, warnings };
}

async function buildText(
  designs: Design[],
  kind: ExportKind,
  extra: { alarms?: unknown[]; collections?: unknown[]; settings?: unknown } = {},
): Promise<PortableExportResult> {
  if (designs.length > MAX_LIBRARY_DESIGNS) {
    throw new Error(`A portable file can hold at most ${MAX_LIBRARY_DESIGNS} designs. Untick some designs, then export again.`);
  }
  const { assets, warnings } = await collectAssets(designs);
  let text: string;
  if (kind === 'design') text = exportDesign(designs[0], assets);
  else if (kind === 'designs') text = exportDesigns(designs, assets);
  else text = exportBundle({ designs, assets, ...extra });
  if (portableTextByteLength(text) > MAX_PORTABLE_FILE_BYTES) {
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

  // Another window may have added designs while videos were being stored.
  const capacityNow = libraryCapacityError(
    store.state.designs.filter((d) => d.origin !== 'builtin').length,
    res.designs.length,
  );
  if (capacityNow) {
    for (const id of stored) await removeStoredPortableVideo(id);
    throw new Error(capacityNow);
  }

  const remapped = remapPortableAssets(res.designs, map);
  const before = store.state;
  let added: Design[] = [];
  let extras = 0;
  try {
    added = store.importDesigns(remapped, res.kind === 'bundle');
    if (res.kind === 'bundle') {
      const b = res.bundle;
      const idMap = new Map<string, string>();
      remapped.forEach((d, i) => idMap.set(d.id, added[i].id));
      if (Array.isArray(b.collections)) {
        for (const c of b.collections as { name?: string; designIds?: unknown[] }[]) {
          if (c && typeof c.name === 'string') {
            const col = store.createCollection(c.name);
            extras++;
            if (Array.isArray(c.designIds)) {
              for (const oldId of c.designIds) {
                if (typeof oldId !== 'string') continue;
                const mapped = idMap.get(oldId);
                if (mapped) store.toggleInCollection(col.id, mapped);
              }
            }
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
    const saved = await store.persistNow();
    if (!saved) throw new Error('The designs could not be saved.');
  } catch (e) {
    store.restoreSnapshot(before);
    for (const id of stored) await removeStoredPortableVideo(id);
    throw new Error(`The designs could not be saved: ${errorText(e)} Nothing was imported.`);
  } finally {
    for (const id of stored) releasePortableVideoGuard(id);
  }

  return { added, kind: res.kind, extras, warnings: res.warnings };
}
