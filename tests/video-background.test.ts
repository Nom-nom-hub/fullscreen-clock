import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assetIdFromSrc,
  captureVideoPoster,
  clearVideoAssetError,
  getResolvedVideoAsset,
  hydrateVideoAssets,
  importVideoFile,
  isLocalVideo,
  isSafePosterUrl,
  MAX_VIDEO_BYTES,
  boundedVideoStart,
  cleanupUnusedVideoAssets,
  reportVideoAssetError,
  resetVideoAssetsForTests,
  validateVideoFile,
  videoAssetSrc,
  videoDisplayState,
} from '../src/services/videoBackground';
import { defaultBackground } from '../src/schema/defaults';
import { sanitizeBackground, isSafeAssetUrl } from '../src/schema/validate';
import type { VideoBackground } from '../src/schema/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

const video = (overrides: Partial<VideoBackground> = {}): VideoBackground => ({
  source: 'file',
  src: 'asset://asset-test',
  stillWhenReducedMotion: true,
  fit: 'cover',
  loop: true,
  muted: true,
  speed: 1,
  start: 0,
  opacity: 1,
  ...overrides,
});

function makeFakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>();
  const request = <T>(fill?: (r: { result: T; error: null; onsuccess?: () => void; onerror?: () => void }) => void) => {
    const req = { result: undefined as unknown as T, error: null, onsuccess: undefined as (() => void) | undefined, onerror: undefined as (() => void) | undefined };
    queueMicrotask(() => {
      fill?.(req as { result: T; error: null; onsuccess?: () => void; onerror?: () => void });
      req.onsuccess?.();
    });
    return req;
  };
  const dbFor = {
    objectStoreNames: { contains: (n: string) => stores.has(n) },
    createObjectStore: (n: string) => {
      stores.set(n, new Map());
      return {};
    },
    transaction: (n: string) => {
      const tx = {
        oncomplete: undefined as (() => void) | undefined,
        onerror: undefined as (() => void) | undefined,
        onabort: undefined as (() => void) | undefined,
        error: null as Error | null,
        objectStore: () => ({
          put: (rec: { id: string }) => {
            stores.get(n)?.set(rec.id, rec);
            const req = request<undefined>();
            queueMicrotask(() => tx.oncomplete?.());
            return req;
          },
          delete: (id: string) => {
            stores.get(n)?.delete(id);
            const req = request<undefined>();
            queueMicrotask(() => tx.oncomplete?.());
            return req;
          },
          getAll: () => {
            const values = Array.from(stores.get(n)?.values() ?? []);
            return request<unknown[]>((r) => {
              r.result = values;
            });
          },
        }),
      };
      return tx;
    },
    close: () => undefined,
  };
  return {
    stores,
    open: () => {
      const req = {
        result: dbFor,
        error: null,
        onupgradeneeded: undefined as (() => void) | undefined,
        onsuccess: undefined as (() => void) | undefined,
        onerror: undefined as (() => void) | undefined,
      };
      queueMicrotask(() => {
        if (!stores.has('videos')) {
          stores.set('videos', new Map());
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };
}

afterEach(() => {
  resetVideoAssetsForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('local video validation', () => {
  it('accepts MP4, WebM and MOV files and reports a clear reason for anything else', () => {
    expect(validateVideoFile({ name: 'clip.mp4', type: 'video/mp4', size: 1024 })).toBeNull();
    expect(validateVideoFile({ name: 'ambient.webm', type: 'video/webm', size: 1024 })).toBeNull();
    expect(validateVideoFile({ name: 'phone.MOV', type: 'video/quicktime', size: 1024 })).toBeNull();
    expect(validateVideoFile({ name: 'clip.mp4', type: '', size: 1024 })).toBeNull();
    expect(validateVideoFile(null)).toBe('Choose a video file.');
    expect(validateVideoFile({ name: 'photo.png', type: 'image/png', size: 10 })).toBe('Use an MP4, WebM or MOV video.');
    expect(validateVideoFile({ name: 'clip.mp4', type: 'text/plain', size: 10 })).toBe('The selected file is not a video.');
    expect(validateVideoFile({ name: 'clip.mp4', type: 'video/mp4', size: 0 })).toBe('The video file is empty.');
    expect(validateVideoFile({ name: 'clip.mp4', type: 'video/mp4', size: MAX_VIDEO_BYTES + 1 })).toBe('Video is too large (max 48 MB).');
  });

  it('uses a short asset reference rather than embedding the video in the design JSON', () => {
    const src = videoAssetSrc('asset-abc_1');
    expect(src).toBe('asset://asset-abc_1');
    expect(assetIdFromSrc(src)).toBe('asset-abc_1');
    expect(isSafeAssetUrl(src)).toBe(true);
    expect(isLocalVideo({ source: 'file', src })).toBe(true);
    expect(isLocalVideo({ source: 'url', src: 'https://example.com/a.mp4' })).toBe(false);
    expect(assetIdFromSrc('https://example.com/a.mp4')).toBeNull();
    expect(assetIdFromSrc('asset://folder/file.mp4')).toBeNull();
    expect(isSafeAssetUrl('asset://folder/file.mp4')).toBe(true);
  });

  it('sanitizes the video fields and rejects unsafe posters', () => {
    const clean = sanitizeBackground({
      type: 'video',
      color: '#123456',
      video: {
        source: 'file',
        src: 'asset://asset-1',
        assetId: 'asset-1',
        name: 'My clip.mp4',
        poster: 'data:image/jpeg;base64,AAAA',
        stillWhenReducedMotion: false,
        fit: 'contain',
        loop: false,
        muted: false,
        speed: 99,
        start: -5,
        opacity: 2,
      },
    });
    expect(clean.video).toMatchObject({
      source: 'file',
      src: 'asset://asset-1',
      assetId: 'asset-1',
      name: 'My clip.mp4',
      poster: 'data:image/jpeg;base64,AAAA',
      stillWhenReducedMotion: false,
      fit: 'contain',
      loop: false,
      muted: false,
      speed: 4,
      start: 0,
      opacity: 1,
    });
    const bad = sanitizeBackground({
      type: 'video',
      video: { source: 'file', src: 'javascript:alert(1)', poster: 'data:text/html;base64,AAAA' },
    });
    expect(bad.video.src).toBe('');
    expect(bad.video.poster).toBeUndefined();
    expect(bad.video.source).toBe('file');
    expect(bad.video.stillWhenReducedMotion).toBe(true);
    expect(defaultBackground().video.source).toBe('url');
    expect(defaultBackground().video.stillWhenReducedMotion).toBe(true);
  });

  it('accepts only small image data URLs as posters', () => {
    expect(isSafePosterUrl('data:image/png;base64,AAAA')).toBe(true);
    expect(isSafePosterUrl('data:image/webp;base64,AAAA')).toBe(true);
    expect(isSafePosterUrl('data:image/svg+xml;base64,AAAA')).toBe(false);
    expect(isSafePosterUrl('https://example.com/poster.jpg')).toBe(false);
    expect(isSafePosterUrl('data:image/png;base64,' + 'A'.repeat(1_000_000))).toBe(false);
  });
});

describe('video display state and colour fallback', () => {
  it('plays a resolved local file at full size when motion is allowed', () => {
    const state = videoDisplayState(video(), { asset: { url: 'asset://localhost/x.mp4', status: 'ready' } });
    expect(state).toEqual({ kind: 'play', url: 'asset://localhost/x.mp4', showPoster: false, message: '' });
  });

  it('shows the saved poster while loading and for an empty local source falls back to the colour', () => {
    const withPoster = video({ poster: 'data:image/jpeg;base64,AAAA' });
    const loading = videoDisplayState(withPoster, { asset: { url: null, status: 'loading' } });
    expect(loading.kind).toBe('loading');
    expect(loading.showPoster).toBe(true);
    expect(loading.message).toBe('');
    expect(videoDisplayState(video(), { asset: { url: null, status: 'loading' } }).showPoster).toBe(false);
    const emptyLocal = videoDisplayState(video({ src: '' }), { asset: { url: null, status: 'missing' } });
    expect(emptyLocal).toEqual({ kind: 'color', url: null, showPoster: false, message: '' });
    for (const empty of [videoDisplayState(video({ src: '   ' }), { asset: { url: null, status: 'missing' } }), videoDisplayState(video({ source: 'url', src: '' }))]) {
      expect(empty.kind).toBe('color');
      expect(empty.message).toBe('');
    }
  });

  it('shows the poster still when reduced motion is on and the option is enabled', () => {
    const v = video({ poster: 'data:image/jpeg;base64,AAAA' });
    const state = videoDisplayState(v, { reducedMotion: true, asset: { url: 'asset://localhost/x.mp4', status: 'ready' } });
    expect(state).toEqual({ kind: 'still', url: 'asset://localhost/x.mp4', showPoster: true, message: '' });
    const noPoster = videoDisplayState(video(), { reducedMotion: true, asset: { url: 'asset://localhost/x.mp4', status: 'ready' } });
    expect(noPoster.kind).toBe('still');
    expect(noPoster.showPoster).toBe(false);
    const off = videoDisplayState(video({ poster: 'data:image/jpeg;base64,AAAA', stillWhenReducedMotion: false }), {
      reducedMotion: true,
      asset: { url: 'asset://localhost/x.mp4', status: 'ready' },
    });
    expect(off.kind).toBe('play');
  });

  it('falls back to the design colour with a clear message for missing or unreadable files', () => {
    expect(videoDisplayState(video(), { asset: { url: null, status: 'loading' } }).kind).toBe('loading');
    const missing = videoDisplayState(video(), { asset: { url: null, status: 'missing' } });
    expect(missing.kind).toBe('missing');
    expect(missing.url).toBeNull();
    expect(missing.message).toContain('missing');
    expect(missing.message).toContain('design colour');
    const unreadable = videoDisplayState(video(), { asset: { url: null, status: 'unreadable' } });
    expect(unreadable.kind).toBe('unreadable');
    expect(unreadable.message).toContain('cannot be read');
    expect(videoDisplayState(video({ src: 'asset://nested/file.mp4' }), { asset: { url: null, status: 'ready' } }).kind).toBe('missing');
  });

  it('handles URL video and empty sources', () => {
    const url = video({ source: 'url', src: 'https://example.com/a.mp4' });
    expect(videoDisplayState(url, { asset: { url: 'https://example.com/a.mp4', status: 'ready' } }).kind).toBe('play');
    expect(videoDisplayState(video({ source: 'url', src: '' }), { asset: { url: null, status: 'missing' } }).kind).toBe('color');
    expect(videoDisplayState(url, { asset: { url: null, status: 'unreadable' } }).kind).toBe('unreadable');
  });
});

describe('video asset registry', () => {
  it('reports loading before hydration, missing after, and remembers read errors', async () => {
    resetVideoAssetsForTests();
    expect(getResolvedVideoAsset('asset://asset-x').status).toBe('loading');
    await hydrateVideoAssets();
    expect(getResolvedVideoAsset('asset://asset-x').status).toBe('missing');

    reportVideoAssetError('https://example.com/broken.mp4');
    expect(getResolvedVideoAsset('https://example.com/broken.mp4').status).toBe('unreadable');
    clearVideoAssetError('https://example.com/broken.mp4');
    expect(getResolvedVideoAsset('https://example.com/broken.mp4').status).toBe('ready');

    reportVideoAssetError('asset://asset-y');
    expect(getResolvedVideoAsset('asset://asset-y').status).toBe('unreadable');
    clearVideoAssetError('asset://asset-y');
    expect(getResolvedVideoAsset('asset://asset-y').status).toBe('missing');
  });

  it('bounds the video start time to the clip length for the looping correction', () => {
    expect(boundedVideoStart(30, 5)).toBeCloseTo(4.95, 5);
    expect(boundedVideoStart(1, 10)).toBe(1);
    expect(boundedVideoStart(-3, 10)).toBe(0);
    expect(boundedVideoStart(2, NaN)).toBe(2);
    expect(boundedVideoStart(2, 0)).toBe(2);
  });

  it('returns no poster when there is no browser decoder', async () => {
    await expect(captureVideoPoster(new Blob(['x']))).resolves.toBeUndefined();
  });

  it('stores a browser-picked video in IndexedDB and resolves it after a reload', async () => {
    const fake = makeFakeIndexedDb();
    vi.stubGlobal('indexedDB', fake);
    // Node has no object URLs by default; give the service a deterministic one.
    const urlAny = URL as unknown as { createObjectURL?: unknown; revokeObjectURL?: unknown };
    const oldCreate = urlAny.createObjectURL;
    const oldRevoke = urlAny.revokeObjectURL;
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:fake-video'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    try {
      resetVideoAssetsForTests();
      const file = new File([new Uint8Array([1, 2, 3, 4])], 'holiday.mp4', { type: 'video/mp4' });
      const imported = await importVideoFile(file);
      expect(imported.src).toMatch(/^asset:\/\/asset-/);
      expect(imported.name).toBe('holiday.mp4');
      expect(imported.src.length).toBeLessThan(80);
      expect(imported.poster).toBeUndefined();
      const rows = Array.from(fake.stores.get('videos')?.values() ?? []) as { id: string; blob: Blob }[];
      expect(rows).toHaveLength(1);
      expect(rows[0].blob).toBe(file);
      expect(getResolvedVideoAsset(imported.src)).toEqual({ url: 'blob:fake-video', status: 'ready' });

      // Simulate a restart: memory is cleared, IndexedDB still has the video.
      resetVideoAssetsForTests();
      await hydrateVideoAssets();
      expect(getResolvedVideoAsset(imported.src)).toEqual({ url: 'blob:fake-video', status: 'ready' });
    } finally {
      if (oldCreate === undefined) delete urlAny.createObjectURL;
      else Object.defineProperty(URL, 'createObjectURL', { value: oldCreate, configurable: true });
      if (oldRevoke === undefined) delete urlAny.revokeObjectURL;
      else Object.defineProperty(URL, 'revokeObjectURL', { value: oldRevoke, configurable: true });
    }
  });

  it('retries hydration after a temporary lookup failure instead of marking videos missing', async () => {
    const fake = makeFakeIndexedDb();
    fake.stores.set('videos', new Map([['asset-retry', { id: 'asset-retry', name: 'clip.mp4', type: 'video/mp4', blob: new Blob(['x']), addedAt: 1 }]]));
    const urlAny = URL as unknown as { createObjectURL?: unknown };
    const oldCreate = urlAny.createObjectURL;
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:retry-video'), configurable: true });
    try {
      resetVideoAssetsForTests();
      // First attempt: storage is unavailable.
      vi.stubGlobal('indexedDB', {
        open: () => {
          const req = { result: null, error: null as Error | null, onupgradeneeded: undefined as (() => void) | undefined, onsuccess: undefined as (() => void) | undefined, onerror: undefined as (() => void) | undefined };
          queueMicrotask(() => {
            req.error = new Error('storage busy');
            req.onerror?.();
          });
          return req;
        },
      });
      await hydrateVideoAssets();
      expect(getResolvedVideoAsset('asset://asset-retry').status).toBe('loading');
      // Second attempt: storage works, so the same reference resolves.
      vi.stubGlobal('indexedDB', fake);
      await hydrateVideoAssets();
      expect(getResolvedVideoAsset('asset://asset-retry')).toEqual({ url: 'blob:retry-video', status: 'ready' });
    } finally {
      if (oldCreate === undefined) delete urlAny.createObjectURL;
      else Object.defineProperty(URL, 'createObjectURL', { value: oldCreate, configurable: true });
    }
  });

  it('removes only unreferenced saved videos and keeps referenced ones', async () => {
    const fake = makeFakeIndexedDb();
    vi.stubGlobal('indexedDB', fake);
    const urlAny = URL as unknown as { createObjectURL?: unknown; revokeObjectURL?: unknown };
    const oldCreate = urlAny.createObjectURL;
    const oldRevoke = urlAny.revokeObjectURL;
    const revoke = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:saved-video'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revoke, configurable: true });
    try {
      resetVideoAssetsForTests();
      const keep = await importVideoFile(new File([new Uint8Array([1])], 'keep.mp4', { type: 'video/mp4' }));
      const drop = await importVideoFile(new File([new Uint8Array([2])], 'drop.mp4', { type: 'video/mp4' }));
      expect(fake.stores.get('videos')?.size).toBe(2);
      const removed = await cleanupUnusedVideoAssets(new Set([keep.assetId]));
      expect(removed).toEqual([drop.assetId]);
      expect(Array.from(fake.stores.get('videos')?.keys() ?? [])).toEqual([keep.assetId]);
      expect(getResolvedVideoAsset(keep.src).status).toBe('ready');
      expect(getResolvedVideoAsset(drop.src).status).toBe('missing');
      expect(revoke).toHaveBeenCalledWith('blob:saved-video');
    } finally {
      if (oldCreate === undefined) delete urlAny.createObjectURL;
      else Object.defineProperty(URL, 'createObjectURL', { value: oldCreate, configurable: true });
      if (oldRevoke === undefined) delete urlAny.revokeObjectURL;
      else Object.defineProperty(URL, 'revokeObjectURL', { value: oldRevoke, configurable: true });
    }
  });

  it('rejects a bad video before touching storage', async () => {
    await expect(importVideoFile(new File(['hello'], 'notes.txt', { type: 'text/plain' }))).rejects.toThrow('Use an MP4, WebM or MOV video.');
  });
});

describe('video background source wiring', () => {
  it('Background renders poster/still, error status and reduced-motion behaviour', () => {
    const bg = read('src/clock/Background.tsx');
    for (const marker of ['videoDisplayState', 'useVideoAsset', 'reducedMotion', 'fsc-bg-poster', 'fsc-bg-status', 'reportVideoAssetError', "state.kind === 'loading'", '[videoSrc, videoKind]']) {
      expect(bg, `Background.tsx must reference ${marker}`).toContain(marker);
    }
    const service = read('src/services/videoBackground.ts');
    expect(service).toContain('URL sources also subscribe');
    expect(service).toContain('listVideoAssetsStrict');
    expect(service).toContain('if (ok) hydrated = true');
    expect(service).toContain('cleanupUnusedVideoAssets');
    expect(service).toContain('boundedVideoStart');
    expect(service).toContain('idbTransaction(tx)');
    const stage = read('src/clock/Stage.tsx');
    expect(stage.match(/reducedMotion=\{settings\.reducedMotion\}/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('Studio offers a local file picker, poster preview, error box and reduced-motion still toggle', () => {
    const inspector = read('src/editor/Inspector.tsx');
    for (const marker of [
      'importVideoFile',
      'Video file',
      'Choose video…',
      'Replace video…',
      'video-poster-preview',
      'ins-error',
      'Still frame when motion is reduced',
      'accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"',
      'stored outside the design',
      'targetSource',
      'cur.id !== targetId',
      'vidImportGen.current !== gen',
      "useVideoAsset(bg.type === 'video' ? bg.video.src : '')",
      'cleanupUnusedVideoAssets',
      'appStore.state.history',
    ]) {
      expect(inspector, `Inspector.tsx must reference ${marker}`).toContain(marker);
    }
    expect(inspector).toContain("options={[{ value: 'solid', label: 'Solid color' }, { value: 'gradient', label: 'Gradient' }, { value: 'image', label: 'Image' }, { value: 'video', label: 'Video' }");
  });

  it('desktop shell enables the asset protocol for the app assets folder and returns saved metadata', () => {
    const conf = JSON.parse(read('src-tauri/tauri.conf.json')) as {
      app: { security: { csp: string; assetProtocol: { enable: boolean; scope: string[] } } };
    };
    expect(conf.app.security.assetProtocol.enable).toBe(true);
    expect(conf.app.security.assetProtocol.scope).toContain('$APPDATA/assets/**');
    expect(conf.app.security.csp).toContain('asset:');
    expect(conf.app.security.csp).toContain('http://asset.localhost');
    const fs = read('src-tauri/src/commands/filesystem.rs');
    for (const marker of ['pub struct SavedAsset', 'pub fn asset_kind', 'file_name', 'file_path', 'pub fn next_asset_id', 'remove_file', 'asset_ids_are_unique_within_the_same_millisecond', 'asset_kind_accepts_images_videos_and_fonts_only', 'sanitize_file_name_blocks_traversal_and_keeps_extension']) {
      expect(fs, `filesystem.rs must contain ${marker}`).toContain(marker);
    }
    expect(read('src-tauri/src/commands/db.rs')).toContain('SELECT file_path FROM assets');
    expect(read('src-tauri/src/lib.rs')).toContain('save_asset');
    const desktop = read('src/services/desktop.ts');
    expect(desktop).toContain("invoke<SavedAssetInfo>('save_asset'");
    expect(desktop).toContain("invoke<StoredAssetInfo[]>('list_assets'");
    expect(desktop).toContain("import('@tauri-apps/api/core')");
  });
});
