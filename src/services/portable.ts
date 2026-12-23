import type { Collection, Design, DesignPlaylist } from '../schema/types';
import {
  exportBundle,
  exportDesign,
  exportDesigns,
  importDesignText,
  libraryCapacityError,
  MAX_LIBRARY_DESIGNS,
  MAX_PORTABLE_FILE_BYTES,
  type PortableAsset,
  type PortableCollection,
} from '../schema/io';
import {
  exportShareCollection,
  exportShareDesign,
  exportSharePlaylist,
  shareFileName,
  type ShareKind,
  type SharedPlaylist,
} from '../schema/share';
import {
  base64DecodedLength,
  findPortableAssetRefs,
  inspectDesignMedia,
  MAX_PORTABLE_VIDEOS,
  portableTextByteLength,
  remapPortableAssets,
  videoMimeTypeForName,
} from '../schema/portable';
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

/** Collections that contain at least one exported design, filtered to the exported set in chosen order. */
export function collectionsForExport(collections: Collection[], designs: Design[]): PortableCollection[] {
  const ids = new Set(designs.map((d) => d.id));
  const out: PortableCollection[] = [];
  for (const c of collections) {
    const designIds = c.designIds.filter((id) => ids.has(id));
    if (designIds.length === 0) continue;
    out.push({ name: c.name, designIds, createdAt: c.createdAt });
  }
  return out;
}

/** Collections for a full backup: keep every collection name and order; keep only exported members. */
function collectionsForBundle(collections: Collection[], designs: Design[]): PortableCollection[] {
  const ids = new Set(designs.map((d) => d.id));
  return collections.map((c) => ({ name: c.name, designIds: c.designIds.filter((id) => ids.has(id)), createdAt: c.createdAt }));
}

async function buildText(
  designs: Design[],
  kind: ExportKind,
  extra: { alarms?: unknown[]; collections?: unknown[]; settings?: unknown } = {},
  collectionsForFile: PortableCollection[] = [],
): Promise<PortableExportResult> {
  if (designs.length > MAX_LIBRARY_DESIGNS) {
    throw new Error(`A portable file can hold at most ${MAX_LIBRARY_DESIGNS} designs. Untick some designs, then export again.`);
  }
  const { assets, warnings } = await collectAssets(designs);
  let text: string;
  if (kind === 'design') text = exportDesign(designs[0], assets, collectionsForFile);
  else if (kind === 'designs') text = exportDesigns(designs, assets, collectionsForFile);
  else {
    const rawCollections = Array.isArray(extra.collections) ? (extra.collections as Collection[]) : [];
    text = exportBundle({ ...extra, collections: collectionsForBundle(rawCollections, designs), designs, assets });
  }
  if (portableTextByteLength(text) > MAX_PORTABLE_FILE_BYTES) {
    throw new Error('This export would be larger than 72 MB. Remove some videos or export fewer designs at once.');
  }
  return { text, warnings, assetCount: assets.length };
}

/** One design, as one portable file that includes its local video files and collections. */
export async function exportPortableDesign(design: Design, collections: Collection[] = appStore.state.collections): Promise<PortableExportResult> {
  return buildText([design], 'design', {}, collectionsForExport(collections, [design]));
}

/** A chosen set of designs, as one portable file that includes their local video files and collections. */
export async function exportPortableDesigns(designs: Design[], collections: Collection[] = appStore.state.collections): Promise<PortableExportResult> {
  if (designs.length === 0) throw new Error('Choose at least one design to export.');
  return buildText(designs, 'designs', {}, collectionsForExport(collections, designs));
}

/** Full backup bundle (designs, alarms, collections, settings) with local video files included. */
export async function exportPortableBundle(designs: Design[], extra: { alarms?: unknown[]; collections?: unknown[]; settings?: unknown }): Promise<PortableExportResult> {
  return buildText(designs, 'bundle', extra);
}

export interface ShareExportResult extends PortableExportResult {
  /** Suggested file name ending in .fsc. */
  name: string;
}

async function finishShare(designs: Design[], name: string, build: (assets: PortableAsset[]) => string): Promise<ShareExportResult> {
  if (designs.length > MAX_LIBRARY_DESIGNS) {
    throw new Error(`A share file can hold at most ${MAX_LIBRARY_DESIGNS} designs.`);
  }
  const { assets, warnings } = await collectAssets(designs);
  const text = build(assets);
  if (portableTextByteLength(text) > MAX_PORTABLE_FILE_BYTES) {
    throw new Error('This share would be larger than 72 MB. Remove some videos or share fewer designs at once.');
  }
  return { text, warnings, assetCount: assets.length, name: shareFileName(name) };
}

/** One design as one `.fsc` share file with checksum, app version and schema version. */
export async function exportPortableShareDesign(design: Design, collections: Collection[] = appStore.state.collections): Promise<ShareExportResult> {
  return finishShare([design], design.name, (assets) => exportShareDesign(design, assets, collectionsForExport(collections, [design])));
}

/** One collection (its designs in chosen order) as one `.fsc` share file. */
export async function exportPortableShareCollection(collection: Collection, designs: Design[] = appStore.state.designs): Promise<ShareExportResult> {
  const byId = new Map(designs.map((d) => [d.id, d]));
  const chosen = collection.designIds.map((id) => byId.get(id)).filter((d): d is Design => !!d);
  if (chosen.length === 0) throw new Error('This collection has no designs to share yet. Add a design, then try again.');
  return finishShare(chosen, collection.name, (assets) => exportShareCollection(collection.name, chosen, assets, collection.designIds));
}

/** One monitor playlist with its designs in order as one `.fsc` share file. */
export async function exportPortableSharePlaylist(playlist: DesignPlaylist, designs: Design[] = appStore.state.designs): Promise<ShareExportResult> {
  const byId = new Map(designs.map((d) => [d.id, d]));
  const chosen = playlist.designIds.map((id) => byId.get(id)).filter((d): d is Design => !!d);
  if (chosen.length === 0) throw new Error('This playlist has no designs to share yet. Add a design, then try again.');
  return finishShare(chosen, playlist.name, (assets) => exportSharePlaylist(playlist, chosen, assets));
}

export type ImportConflictChoice = 'replace' | 'keep' | 'skip';

export interface ImportPlanItem {
  index: number;
  name: string;
  duplicate: boolean;
  existingId: string | null;
  existingName: string | null;
  /** Built-in presets can never be replaced; they are offered Keep both or Skip only. */
  replaceable: boolean;
  /** Revision seen when the import was planned, used to avoid overwriting later edits. */
  existingUpdatedAt?: string | null;
}

export interface PortableImportPlan {
  kind: 'design' | 'designs' | 'bundle';
  items: ImportPlanItem[];
  newCount: number;
  duplicateCount: number;
  collectionCount: number;
  alarmCount: number;
  warnings: string[];
  /** Present for a checksummed `.fsc` share file. */
  shareKind?: ShareKind;
  shareName?: string;
  appVersion?: string;
  schemaVersion?: number;
  previewDesigns?: Design[];
  playlist?: SharedPlaylist;
}

export interface ImportChoiceCounts {
  new: number;
  replace: number;
  keepBoth: number;
  skip: number;
  total: number;
}

export interface PortableImportOutcome {
  /** Newly added designs (new names or Keep both copies). */
  added: Design[];
  /** Existing designs replaced in place (same id). */
  replaced: Design[];
  skipped: number;
  kind: 'design' | 'designs' | 'bundle';
  extras: number;
  warnings: string[];
  importedCount: number;
  collections: number;
  shareKind?: ShareKind;
  playlistName?: string | null;
  /** True when a backup bundle restored its saved settings. */
  settingsRestored?: boolean;
}

function errorText(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return message && message !== 'undefined' ? message : 'The file could not be imported.';
}

function findExistingByName(designs: Design[], name: string): Design | undefined {
  const key = name.trim().toLowerCase();
  const hits = designs.filter((d) => d.name.trim().toLowerCase() === key);
  return hits.find((d) => d.origin !== 'builtin') ?? hits[0];
}

/**
 * Plan conflicts in file order. A second design with the same name inside one file never
 * gets Replace against the same target as an earlier copy; it can be kept (renamed) or skipped.
 */
function planItemsForDesigns(designs: Design[], library: Design[]): ImportPlanItem[] {
  const seen = new Set<string>();
  return designs.map((design, index) => {
    const key = design.name.trim().toLowerCase();
    const existing = findExistingByName(library, design.name);
    const duplicateInFile = seen.has(key);
    seen.add(key);
    if (existing) {
      return {
        index,
        name: design.name,
        duplicate: true,
        existingId: existing.id,
        existingName: existing.name,
        replaceable: !duplicateInFile && existing.origin !== 'builtin',
        existingUpdatedAt: existing.updatedAt ?? null,
      };
    }
    return {
      index,
      name: design.name,
      duplicate: duplicateInFile,
      existingId: null,
      existingName: null,
      replaceable: false,
    };
  });
}

/**
 * Validate a file and compare its design names with the library without changing anything.
 * The import dialog uses this to show conflicts and counts before the user chooses.
 */
export function planPortableImport(text: string, store: AppStore = appStore, opts: { requireShare?: boolean } = {}): PortableImportPlan {
  const res = importDesignText(text, opts);
  if (!res.ok) throw new Error(res.error);
  const items = planItemsForDesigns(res.designs, store.state.designs);
  return {
    kind: res.kind,
    items,
    newCount: items.filter((x) => !x.duplicate).length,
    duplicateCount: items.filter((x) => x.duplicate).length,
    collectionCount: res.collections.length,
    alarmCount: res.kind === 'bundle' && res.bundle && Array.isArray(res.bundle.alarms) ? res.bundle.alarms.length : 0,
    warnings: res.warnings,
    ...(res.share ? {
      shareKind: res.share.kind,
      shareName: res.share.name,
      appVersion: res.share.appVersion,
      schemaVersion: res.share.schemaVersion,
      previewDesigns: res.designs,
      ...(res.playlist ? { playlist: res.playlist } : {}),
    } : {}),
  };
}

/** Normalise a choice for one incoming design: new designs are always added; built-ins never replace. */
export function normalizedImportChoice(item: ImportPlanItem, choice: ImportConflictChoice | undefined): 'new' | 'replace' | 'keep' | 'skip' {
  if (!item.duplicate) return 'new';
  if (choice === 'skip') return 'skip';
  if (choice === 'replace' && item.replaceable) return 'replace';
  return 'keep';
}

/** Counts shown in the import dialog: how many are new, replace, keep both or skipped. */
export function importPlanCounts(plan: PortableImportPlan, choices: Record<number, ImportConflictChoice>): ImportChoiceCounts {
  const counts: ImportChoiceCounts = { new: 0, replace: 0, keepBoth: 0, skip: 0, total: plan.items.length };
  for (const item of plan.items) {
    const choice = normalizedImportChoice(item, choices[item.index]);
    if (choice === 'new') counts.new++;
    else if (choice === 'replace') counts.replace++;
    else if (choice === 'keep') counts.keepBoth++;
    else counts.skip++;
  }
  return counts;
}

/**
 * Validate the whole file, ask the store for the chosen replace/keep/skip result, store only
 * video files used by imported designs under fresh local ids, remap references, restore
 * collections and extras, and save once. On any failure, newly stored video files are removed
 * and the library, collections and alarms are restored to the previous snapshot.
 */
export async function importPortableText(
  text: string,
  store: AppStore = appStore,
  options: { choices?: Record<number, ImportConflictChoice>; requireShare?: boolean } = {},
): Promise<PortableImportOutcome> {
  const res = importDesignText(text, { requireShare: options.requireShare });
  if (!res.ok) throw new Error(res.error);
  const choices = options.choices ?? {};
  const items = planItemsForDesigns(res.designs, store.state.designs);
  const resolutions = items.map((item) => {
    const choice = normalizedImportChoice(item, choices[item.index]);
    if (choice === 'skip') return { choice: 'skip' as const };
    if (choice === 'replace') {
      return {
        choice: 'replace' as const,
        existingId: item.existingId ?? undefined,
        expectedUpdatedAt: item.existingUpdatedAt ?? undefined,
      };
    }
    return { choice: 'keep' as const };
  });
  const skippedSourceIds = new Set(res.designs.filter((_, i) => resolutions[i].choice === 'skip').map((d) => d.id));

  // Only new names and Keep both copies add to the custom design count; replace and skip do not.
  const adds = resolutions.filter((r) => r.choice === 'keep').length;
  const existingCustom = store.state.designs.filter((d) => d.origin !== 'builtin').length;
  const capacity = libraryCapacityError(existingCustom, adds);
  if (capacity) throw new Error(capacity);

  // Only video files used by designs that are actually imported are stored.
  const selectedDesigns = res.designs.filter((_, i) => resolutions[i].choice !== 'skip');
  if (selectedDesigns.length === 0) {
    // Skipping every design is a clean no-op, even for a bundle with collections and alarms.
    return {
      added: [],
      replaced: [],
      skipped: resolutions.length,
      kind: res.kind,
      extras: 0,
      warnings: res.warnings,
      importedCount: 0,
      collections: 0,
      settingsRestored: false,
      ...(res.share ? { shareKind: res.share.kind } : {}),
      playlistName: null,
    };
  }
  const needed = new Set<string>();
  for (const design of selectedDesigns) {
    const media = inspectDesignMedia(design, design.name);
    if (media.ok) media.refs.forEach((id) => needed.add(id));
  }
  const map = new Map<string, string>();
  const stored: string[] = [];
  try {
    for (const asset of res.assets) {
      if (!needed.has(asset.id)) continue;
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
    adds,
  );
  if (capacityNow) {
    for (const id of stored) await removeStoredPortableVideo(id);
    throw new Error(capacityNow);
  }

  const remapped = remapPortableAssets(res.designs, map);
  const before = store.state;
  let added: Design[] = [];
  let replaced: Design[] = [];
  let skipped = 0;
  let extras = 0;
  let importCollections = 0;
  let settingsRestored = false;
  let playlistName: string | null = null;
  let afterImport: typeof before | null = null;
  try {
    // Refuse to overwrite a design that changed after the dialog was planned (assets may have taken time to store).
    for (let i = 0; i < items.length; i++) {
      if (resolutions[i].choice !== 'replace') continue;
      const item = items[i];
      const current = item.existingId ? store.getDesign(item.existingId) : undefined;
      if (!current || (item.existingUpdatedAt && current.updatedAt !== item.existingUpdatedAt)) {
        throw new Error(`“${item.name}” changed after the import was prepared. Nothing was imported; try again.`);
      }
    }
    const result = store.importDesignsResolved(remapped, resolutions);
    added = result.added;
    replaced = result.replaced;
    skipped = result.skipped;
    const idMap = new Map<string, string>();
    result.ids.forEach((newId, i) => {
      if (newId) idMap.set(res.designs[i].id, newId);
    });

    for (const c of res.collections) {
      const mappedMembers = (c.designIds ?? []).map((oldId) => idMap.get(oldId)).filter((id): id is string => !!id);
      // A bundle keeps a collection that was empty in the backup, but not one whose members were all skipped.
      const hadMembers = Array.isArray(c.designIds) && c.designIds.length > 0;
      if (mappedMembers.length === 0 && (res.kind !== 'bundle' || hadMembers)) continue;
      const existing = store.state.collections.find((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase());
      const col = existing ?? store.createCollection(c.name);
      if (!existing) extras++;
      importCollections++;
      for (const id of mappedMembers) store.addToCollection(col.id, id);
    }

    if (res.playlist) {
      const p = res.playlist;
      const mappedIds = (p.designIds ?? []).map((oldId) => idMap.get(oldId)).filter((id): id is string => !!id);
      if (mappedIds.length > 0) {
        const created = store.createPlaylist(p.name);
        // If a playlist with this name already exists, keep this one as a separate copy.
        if (store.state.playlists.some((x) => x.id !== created.id && x.name.toLowerCase() === created.name.toLowerCase())) {
          store.renamePlaylist(created.id, created.name);
        }
        store.updatePlaylist(created.id, { shape: p.shape, rotateMinutes: p.rotateMinutes as DesignPlaylist['rotateMinutes'] });
        for (const did of mappedIds) store.addDesignToPlaylist(created.id, did);
        for (const w of p.dayWindows) {
          const mapped = idMap.get(w.designId);
          if (mapped) store.setPlaylistDayWindow(created.id, mapped, w.start, w.end);
        }
        const savedPlaylist = store.state.playlists.find((x) => x.id === created.id);
        playlistName = savedPlaylist?.name ?? p.name;
        extras++;
      }
    }

    if (res.kind === 'bundle') {
      const b = res.bundle;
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
      if (b.settings && typeof b.settings === 'object' && !Array.isArray(b.settings)) {
        settingsRestored = store.importBundleSettings(b.settings, idMap, skippedSourceIds);
      }
    }
    afterImport = store.state;
    const saved = await store.persistNow();
    if (!saved) throw new Error('The designs could not be saved.');
  } catch (e) {
    // Roll back only the import's changes; user edits made while the save was pending are kept.
    if (afterImport) store.rollbackSnapshot(before, afterImport);
    else store.restoreSnapshot(before);
    for (const id of stored) await removeStoredPortableVideo(id);
    throw new Error(`The designs could not be saved: ${errorText(e)} Nothing was imported.`);
  } finally {
    for (const id of stored) releasePortableVideoGuard(id);
  }

  return {
    added,
    replaced,
    skipped,
    kind: res.kind,
    extras,
    warnings: res.warnings,
    importedCount: added.length + replaced.length,
    collections: importCollections,
    settingsRestored,
    ...(res.share ? { shareKind: res.share.kind } : {}),
    playlistName,
  };
}
