/**
 * Local video background assets.
 *
 * The video binary never goes into the design JSON. Desktop files are written to
 * `<app data>/assets` by the Rust shell; browser files live in IndexedDB. The design
 * stores only `asset://<asset id>` plus an optional small poster data URL.
 */
import { useEffect, useState } from 'react';
import type { Design, VideoBackground } from '../schema/types';
import { deleteVideoAsset, isDesktop, listVideoAssetsStrict, saveVideoAsset } from './desktop';
import { MAX_VIDEO_BYTES, bytesToBase64, decodeBase64Strict, sniffVideoContainer, videoMimeTypeForName } from '../schema/portable';

export { MAX_VIDEO_BYTES } from '../schema/portable';
const POSTER_LIMIT = 900_000;

export interface ImportedVideo {
  src: string;
  assetId: string;
  name: string;
  poster?: string;
}

export interface VideoFileLike {
  name: string;
  type: string;
  size: number;
}

/** Check a picked video before reading it. Returns an error message, or null when acceptable. */
export function validateVideoFile(file: VideoFileLike | null | undefined): string | null {
  if (!file) return 'Choose a video file.';
  if (!/\.(mp4|webm|mov)$/i.test(file.name)) return 'Use an MP4, WebM or MOV video.';
  if (file.type && !/^video\//i.test(file.type)) return 'The selected file is not a video.';
  if (!Number.isFinite(file.size) || file.size <= 0) return 'The video file is empty.';
  if (file.size > MAX_VIDEO_BYTES) return 'Video is too large (max 48 MB).';
  return null;
}

export function assetIdFromSrc(src: string | undefined): string | null {
  if (!src) return null;
  const m = /^asset:\/\/([A-Za-z0-9._-]+)$/.exec(src.trim());
  return m ? m[1] : null;
}

export function videoAssetSrc(assetId: string): string {
  return `asset://${assetId}`;
}

export function isLocalVideo(video: Pick<VideoBackground, 'source' | 'src'>): boolean {
  return video.source === 'file' || video.src.startsWith('asset://');
}

/** Collect the local video asset ids referenced by a design's canvas and saved variants. */
export function collectDesignVideoAssetIds(design: Design | null | undefined, refs: Set<string> = new Set()): Set<string> {
  if (!design) return refs;
  const collectBg = (b: Design['canvas']['background'] | undefined) => {
    if (b?.type === 'video' && b.video.source === 'file') {
      const id = assetIdFromSrc(b.video.src);
      if (id) refs.add(id);
    }
  };
  collectBg(design.canvas.background);
  design.variants?.forEach((v) => collectBg(v.background));
  return refs;
}

export function isSafePosterUrl(v: unknown): v is string {
  return typeof v === 'string' && v.length <= POSTER_LIMIT && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(v);
}

/* ------------------------------ Asset registry ------------------------------ */

const assetUrls = new Map<string, string>();
const assetErrors = new Set<string>();

/**
 * Imported videos are saved a moment before their design is committed. Guards stored as
 * separate localStorage keys keep cleanup in another window from deleting them in that
 * window of time, and let two windows mark different imports without overwriting each other.
 */
const PENDING_GUARD_PREFIX = 'fsc.videoPendingImport.v1.';
const ACTIVE_IMPORT_PREFIX = 'fsc.videoImportActive.v1.';
const PENDING_GUARD_MS = 10 * 60 * 1000;

function readGuardTimestamp(key: string): number | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const at = Number(raw);
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  }
}

function storageKeysWithPrefix(prefix: string): string[] {
  const keys: string[] = [];
  try {
    if (typeof localStorage === 'undefined') return keys;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) keys.push(key);
    }
  } catch {
    /* guard reads are best-effort */
  }
  return keys;
}

function isFreshGuard(key: string, now = Date.now()): boolean {
  const at = readGuardTimestamp(key);
  if (at === null) return false;
  if (now - at < PENDING_GUARD_MS) return true;
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore stale guard cleanup failures */
  }
  return false;
}

function markPendingGuard(id: string) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(PENDING_GUARD_PREFIX + id, String(Date.now()));
  } catch {
    /* The guard is best-effort; storage failures keep the old behaviour. */
  }
}

function clearPendingGuard(id: string) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(PENDING_GUARD_PREFIX + id);
  } catch {
    /* ignore */
  }
}

/** Mark a desktop save as in progress before the file becomes visible to cleanup. */
function markActiveImport(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(ACTIVE_IMPORT_PREFIX + token, String(Date.now()));
    return token;
  } catch {
    return null;
  }
}

function clearActiveImport(token: string | null) {
  if (!token) return;
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ACTIVE_IMPORT_PREFIX + token);
  } catch {
    /* ignore */
  }
}

function hasActiveImport(now = Date.now()): boolean {
  return storageKeysWithPrefix(ACTIVE_IMPORT_PREFIX).some((key) => isFreshGuard(key, now));
}

/** Release the import guard once the design is committed or rolled back. */
export function releasePortableVideoGuard(id: string): void {
  clearPendingGuard(id);
}
const listeners = new Set<() => void>();
let hydrated = false;
let hydratePromise: Promise<void> | null = null;

function notify() {
  listeners.forEach((cb) => cb());
}

export function subscribeVideoAssets(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export type VideoAssetStatus = 'loading' | 'ready' | 'missing' | 'unreadable';

export interface ResolvedVideoAsset {
  url: string | null;
  status: VideoAssetStatus;
}

export function getResolvedVideoAsset(src: string): ResolvedVideoAsset {
  const id = assetIdFromSrc(src);
  if (!id) {
    const url = src.trim();
    if (!url) return { url: null, status: 'missing' };
    if (assetErrors.has(url)) return { url: null, status: 'unreadable' };
    return { url, status: 'ready' };
  }
  if (assetErrors.has(id)) return { url: null, status: 'unreadable' };
  const url = assetUrls.get(id);
  if (url) return { url, status: 'ready' };
  return { url: null, status: hydrated ? 'missing' : 'loading' };
}

export function reportVideoAssetError(src: string): void {
  const id = assetIdFromSrc(src);
  const key = id ?? src;
  if (!key || assetErrors.has(key)) return;
  assetErrors.add(key);
  notify();
}

export function clearVideoAssetError(src: string): void {
  const id = assetIdFromSrc(src);
  const key = id ?? src;
  if (assetErrors.delete(key)) notify();
}

export function resetVideoAssetsForTests(): void {
  assetUrls.clear();
  assetErrors.clear();
  hydrated = false;
  hydratePromise = null;
  notify();
}

/* ------------------------------ Browser IndexedDB ------------------------------ */

interface StoredVideoRecord {
  id: string;
  name: string;
  type: string;
  blob: Blob;
  addedAt: number;
}

const DB_NAME = 'fullscreen-clock-assets';
const STORE = 'videos';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Local video storage is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local video storage.'));
  });
}

function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Local video storage failed.'));
  });
}

function idbTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Local video storage failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Local video storage was aborted.'));
  });
}

async function putBrowserVideo(record: StoredVideoRecord): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    // Wait for the transaction to commit, not only for the put request to succeed.
    await idbTransaction(tx);
  } finally {
    db.close();
  }
}

async function listBrowserVideos(): Promise<StoredVideoRecord[]> {
  const db = await openDb();
  try {
    const rows = await idbRequest(db.transaction(STORE, 'readonly').objectStore(STORE).getAll());
    return Array.isArray(rows) ? (rows as StoredVideoRecord[]) : [];
  } finally {
    db.close();
  }
}

async function getBrowserVideo(id: string): Promise<StoredVideoRecord | null> {
  const db = await openDb();
  try {
    const row = await idbRequest(db.transaction(STORE, 'readonly').objectStore(STORE).get(id));
    return row && typeof row === 'object' ? (row as StoredVideoRecord) : null;
  } finally {
    db.close();
  }
}

async function deleteBrowserVideo(id: string): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    await idbTransaction(tx);
  } finally {
    db.close();
  }
}

/**
 * Delete saved local videos that no design references any more. Only called after the
 * caller confirms the references; lookups fail safe and leave files alone.
 */
export async function cleanupUnusedVideoAssets(referenced: Set<string>): Promise<string[]> {
  let ids: string[] = [];
  try {
    if (isDesktop()) {
      const assets = await listVideoAssetsStrict();
      if (!assets) return [];
      ids = assets.map((a) => a.id);
    } else if (typeof indexedDB !== 'undefined') {
      ids = (await listBrowserVideos()).map((r) => r.id);
    }
  } catch (e) {
    console.warn('Could not list local video assets for cleanup', e);
    return [];
  }
  const removed: string[] = [];
  for (const id of ids) {
    if (referenced.has(id)) continue;
    // Re-read the shared guards right before deleting, so a fresh import in another window wins.
    const now = Date.now();
    if (isFreshGuard(PENDING_GUARD_PREFIX + id, now) || hasActiveImport(now)) continue;
    try {
      if (isDesktop()) await deleteVideoAsset(id);
      else await deleteBrowserVideo(id);
      const url = assetUrls.get(id);
      if (url && url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      }
      assetUrls.delete(id);
      assetErrors.delete(id);
      removed.push(id);
    } catch (e) {
      console.warn('Could not remove unused video asset', id, e);
    }
  }
  if (removed.length) notify();
  return removed;
}

/* ------------------------------ Hydration ------------------------------ */

/** Load local video references into memory. Safe to call more than once. */
export function hydrateVideoAssets(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    let ok = false;
    try {
      if (isDesktop()) {
        const [assets, core] = await Promise.all([listVideoAssetsStrict(), import('@tauri-apps/api/core')]);
        if (assets === null) throw new Error('The local video list could not be read.');
        for (const a of assets) {
          if (a.kind !== 'video' || !a.filePath) continue;
          try {
            assetUrls.set(a.id, core.convertFileSrc(a.filePath));
          } catch {
            /* leave unresolved so it reports as missing */
          }
        }
        ok = true;
      } else if (typeof indexedDB !== 'undefined') {
        const rows = await listBrowserVideos();
        for (const row of rows) {
          if (!row || typeof row.id !== 'string' || !row.blob) continue;
          try {
            assetUrls.set(row.id, URL.createObjectURL(row.blob));
          } catch {
            /* unreadable record */
          }
        }
        ok = true;
      } else {
        ok = true;
      }
    } catch (e) {
      console.warn('Could not load local video assets', e);
    } finally {
      // Leave hydration incomplete after a lookup failure so a later call can retry.
      if (ok) hydrated = true;
      hydratePromise = null;
      notify();
    }
  })();
  return hydratePromise;
}

/** Used by components: resolves an asset and re-renders when assets or errors change. */
export function useVideoAsset(src: string): ResolvedVideoAsset {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!src) return;
    if (assetIdFromSrc(src) && !hydrated) void hydrateVideoAssets();
    // URL sources also subscribe so an error reported by the video element re-renders.
    return subscribeVideoAssets(() => setTick((t) => t + 1));
  }, [src]);
  return getResolvedVideoAsset(src);
}

/* ------------------------------ Poster capture ------------------------------ */

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the video file.'));
    reader.readAsDataURL(file);
  });
}

function blobToBase64(file: Blob): Promise<string> {
  return readAsDataUrl(file).then((s) => s.slice(s.indexOf(',') + 1));
}

async function blobToBase64Bytes(file: Blob): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  return bytesToBase64(buf);
}

/** Grab a small JPEG of the first readable frame. Returns undefined when decoding is unavailable. */
export async function captureVideoPoster(file: Blob, maxWidth = 960): Promise<string | undefined> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined;
  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        fn();
      };
      const timer = setTimeout(() => finish(() => reject(new Error('Video preview timed out.'))), 4000);
      const done = () => finish(() => {
        clearTimeout(timer);
        resolve();
      });
      const fail = () => finish(() => {
        clearTimeout(timer);
        reject(new Error('Video could not be decoded.'));
      });
      video.onloadeddata = () => {
        try {
          const d = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
          video.currentTime = d > 0.2 ? Math.min(0.1, d / 2) : 0;
        } catch {
          /* use the current frame */
        }
      };
      video.onseeked = done;
      video.onerror = fail;
      // Some formats fire loadeddata without a seek callback for very short clips.
      video.oncanplay = () => {
        if (video.readyState >= 2 && (!Number.isFinite(video.duration) || video.duration <= 0.2)) done();
      };
    });
    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (!vw || !vh) return undefined;
    const scale = Math.min(1, maxWidth / Math.max(vw, vh));
    const w = Math.max(1, Math.round(vw * scale));
    const h = Math.max(1, Math.round(vh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    return isSafePosterUrl(dataUrl) ? dataUrl : undefined;
  } catch {
    return undefined;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        /* ignore */
      }
    }
  }
}

/* ------------------------------ Portable export / import ------------------------------ */

export interface PortableVideoInput {
  id: string;
  name: string;
  type: string;
  dataBase64: string;
}

/** Read a saved local video's bytes for a portable design export. Returns null when the asset is missing. */
export async function readVideoAssetForPortableExport(id: string): Promise<{ name: string; type: string; dataBase64: string } | null> {
  if (isDesktop()) {
    const assets = await listVideoAssetsStrict();
    if (assets === null) throw new Error('The saved video files could not be read. Try again.');
    const hit = assets.find((a) => a.id === id);
    if (!hit) return null;
    try {
      const core = await import('@tauri-apps/api/core');
      const res = await fetch(core.convertFileSrc(hit.filePath));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (blob.size <= 0) return null;
      if (blob.size > MAX_VIDEO_BYTES) throw new Error('Video is too large (max 48 MB).');
      return { name: hit.name, type: blob.type || 'video/mp4', dataBase64: await blobToBase64Bytes(blob) };
    } catch (e) {
      throw new Error(`The video file “${hit.name}” could not be read: ${(e as Error).message}`);
    }
  }
  if (typeof indexedDB === 'undefined') throw new Error('Local video storage is not available in this browser.');
  let row: StoredVideoRecord | null = null;
  try {
    row = await getBrowserVideo(id);
  } catch (e) {
    throw new Error(`The local video files could not be read: ${(e as Error).message}`);
  }
  if (!row || !row.blob) return null;
  if (row.blob.size > MAX_VIDEO_BYTES) throw new Error('Video is too large (max 48 MB).');
  return { name: row.name || `${id}.mp4`, type: row.type || row.blob.type || 'video/mp4', dataBase64: await blobToBase64Bytes(row.blob) };
}

/** Store a validated portable video and return its new local id and reference. */
export async function storePortableVideoAsset(input: PortableVideoInput): Promise<{ id: string; src: string }> {
  const bytes = decodeBase64Strict(input.dataBase64, Math.ceil(MAX_VIDEO_BYTES * 1.38));
  if (!bytes || bytes.length === 0) throw new Error('The video data is not valid base64.');
  if (bytes.length > MAX_VIDEO_BYTES) throw new Error('Video is too large (max 48 MB).');
  const container = sniffVideoContainer(bytes);
  if (!container) throw new Error('The video is not a readable MP4, WebM or MOV file.');
  const safeName = input.name.replace(/[\\/]/g, '_').slice(0, 160) || `video.${container === 'webm' ? 'webm' : 'mp4'}`;
  // The actual filename extension and detected container decide the MIME type used to store the video.
  const type = videoMimeTypeForName(safeName) ?? (container === 'webm' ? 'video/webm' : 'video/mp4');
  if (isDesktop()) {
    // Mark the import active before the desktop save, so cleanup in another window cannot
    // delete the file between the shell registering it and this window recording its id.
    const active = markActiveImport();
    let saved: Awaited<ReturnType<typeof saveVideoAsset>>;
    try {
      saved = await saveVideoAsset(safeName, input.dataBase64);
      if (!saved || !saved.id) throw new Error('The video could not be saved in the app data folder.');
      // Guard the exact id before clearing the active marker and before any further await.
      markPendingGuard(saved.id);
    } finally {
      clearActiveImport(active);
    }
    try {
      const core = await import('@tauri-apps/api/core');
      assetUrls.set(saved.id, core.convertFileSrc(saved.filePath));
    } catch {
      /* resolves on next hydration */
    }
    hydrated = true;
    assetErrors.delete(saved.id);
    notify();
    return { id: saved.id, src: videoAssetSrc(saved.id) };
  }
  if (typeof indexedDB === 'undefined') throw new Error('Local video storage is not available in this browser.');
  const id = `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer as ArrayBuffer], { type });
  // Guard before the write so another window cannot list and delete the new blob in between.
  markPendingGuard(id);
  try {
    await putBrowserVideo({ id, name: safeName, type, blob, addedAt: Date.now() });
  } catch (e) {
    clearPendingGuard(id);
    throw e;
  }
  assetUrls.set(id, URL.createObjectURL(blob));
  hydrated = true;
  assetErrors.delete(id);
  notify();
  return { id, src: videoAssetSrc(id) };
}

/** Remove a newly stored portable video when a later save in the same import fails. */
export async function removeStoredPortableVideo(id: string): Promise<void> {
  clearPendingGuard(id);
  try {
    if (isDesktop()) await deleteVideoAsset(id);
    else if (typeof indexedDB !== 'undefined') await deleteBrowserVideo(id);
  } catch (e) {
    console.warn('Could not roll back imported video', id, e);
  }
  const url = assetUrls.get(id);
  if (url && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
  assetUrls.delete(id);
  assetErrors.delete(id);
  notify();
}

/* ------------------------------ Import ------------------------------ */

/** Store a picked video file outside the design JSON and return the reference for the design. */
export async function importVideoFile(file: File): Promise<ImportedVideo> {
  const problem = validateVideoFile(file);
  if (problem) throw new Error(problem);
  const poster = await captureVideoPoster(file).catch(() => undefined);
  if (isDesktop()) {
    const base64 = await blobToBase64(file);
    // Guard the write from cleanup in another window, then guard the exact id before any further await.
    const active = markActiveImport();
    let saved: Awaited<ReturnType<typeof saveVideoAsset>>;
    try {
      saved = await saveVideoAsset(file.name, base64);
      if (!saved || !saved.id) throw new Error('The video could not be saved in the app data folder.');
      markPendingGuard(saved.id);
    } finally {
      clearActiveImport(active);
    }
    try {
      const core = await import('@tauri-apps/api/core');
      assetUrls.set(saved.id, core.convertFileSrc(saved.filePath));
    } catch {
      /* saved file is still referenced; it will resolve on next hydration */
    }
    hydrated = true;
    assetErrors.delete(saved.id);
    notify();
    return { src: videoAssetSrc(saved.id), assetId: saved.id, name: saved.name || file.name, poster };
  }
  if (typeof indexedDB === 'undefined') throw new Error('Local video storage is not available in this browser.');
  const id = `asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  markPendingGuard(id);
  try {
    await putBrowserVideo({ id, name: file.name, type: file.type || 'video/mp4', blob: file, addedAt: Date.now() });
  } catch (e) {
    clearPendingGuard(id);
    throw e;
  }
  assetUrls.set(id, URL.createObjectURL(file));
  hydrated = true;
  assetErrors.delete(id);
  notify();
  return { src: videoAssetSrc(id), assetId: id, name: file.name, poster };
}

/** Clamp a saved start time to the clip length, including the loop correction. */
export function boundedVideoStart(start: number, duration: number): number {
  const s = Number.isFinite(start) ? Math.max(0, start) : 0;
  if (!Number.isFinite(duration) || duration <= 0) return s;
  return Math.min(s, Math.max(0, duration - 0.05));
}

/* ------------------------------ Display state ------------------------------ */

export type VideoDisplayKind = 'play' | 'still' | 'loading' | 'missing' | 'unreadable' | 'color';

export interface VideoDisplayState {
  kind: VideoDisplayKind;
  url: string | null;
  showPoster: boolean;
  message: string;
}

/** Decide what a video background should paint, including the colour fallback and error state. */
export function videoDisplayState(
  video: VideoBackground,
  opts: { reducedMotion?: boolean; asset?: ResolvedVideoAsset } = {},
): VideoDisplayState {
  const local = isLocalVideo(video);
  const src = video.src.trim();
  const hasPoster = !!video.poster && isSafePosterUrl(video.poster);
  if (!src) return { kind: 'color', url: null, showPoster: false, message: '' };
  let resolved: ResolvedVideoAsset;
  if (local) {
    const id = assetIdFromSrc(video.src);
    resolved = opts.asset ?? getResolvedVideoAsset(video.src);
    if (!id) return { kind: 'missing', url: null, showPoster: false, message: 'Video file is missing. The design colour shows instead.' };
    if (resolved.status === 'loading') return { kind: 'loading', url: null, showPoster: hasPoster, message: '' };
    if (resolved.status === 'missing') return { kind: 'missing', url: null, showPoster: false, message: 'Video file is missing. The design colour shows instead.' };
    if (resolved.status === 'unreadable') return { kind: 'unreadable', url: null, showPoster: false, message: 'Video file cannot be read. The design colour shows instead.' };
  } else {
    resolved = { url: src, status: 'ready' };
    if (opts.asset?.status === 'unreadable') {
      return { kind: 'unreadable', url: null, showPoster: false, message: 'Video cannot be read. The design colour shows instead.' };
    }
  }
  const still = video.stillWhenReducedMotion !== false && !!opts.reducedMotion;
  if (still) {
    return { kind: 'still', url: resolved.url, showPoster: hasPoster, message: '' };
  }
  return { kind: 'play', url: resolved.url, showPoster: false, message: '' };
}

