import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  resolveSavedWindowMonitor,
  savedWindowDisplayOptions,
  type MonitorLike,
} from '../src/services/monitors';
import { assetIdFromSrc, cleanupUnusedVideoAssets, getResolvedVideoAsset, reportVideoAssetError, resetVideoAssetsForTests } from '../src/services/videoBackground';
import { validateDesign } from '../src/schema/validate';
import { defaultBackground } from '../src/schema/defaults';
import { BackgroundView } from '../src/clock/Background';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

const left: MonitorLike = { id: 0, name: 'Left', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0, key: 'left-1920x1080' };
const right: MonitorLike = { id: 1, name: 'Right', width: 2560, height: 1440, scaleFactor: 1, isPrimary: false, x: 1920, y: 0, key: 'right-2560x1440' };
// Same physical displays after Windows changes the enumeration order.
const reordered: MonitorLike[] = [{ ...right, id: 0 }, { ...left, id: 1 }];

function makeFakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>();
  const request = <T,>(fill?: (r: { result: T; error: null; onsuccess?: () => void; onerror?: () => void }) => void) => {
    const req = { result: undefined as unknown as T, error: null as Error | null, onsuccess: undefined as (() => void) | undefined, onerror: undefined as (() => void) | undefined };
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

beforeEach(() => resetVideoAssetsForTests());
afterEach(() => {
  resetVideoAssetsForTests();
  vi.unstubAllGlobals();
});

describe('PR 16 High: saved clock windows follow display identity across reorder', () => {
  it('resolves a saved stable display key to the physical display in its new slot', () => {
    expect(resolveSavedWindowMonitor(reordered, 'left-1920x1080')?.id).toBe(1);
    expect(resolveSavedWindowMonitor(reordered, 'right-2560x1440')?.id).toBe(0);
    expect(resolveSavedWindowMonitor(reordered, 'left-1920x1080')?.name).toBe('Left');
  });

  it('still resolves legacy numeric slot keys and falls back to primary for missing displays', () => {
    expect(resolveSavedWindowMonitor(reordered, '0')?.name).toBe('Right');
    expect(resolveSavedWindowMonitor(reordered, '1')?.name).toBe('Left');
    expect(resolveSavedWindowMonitor(reordered, null)?.name).toBe('Left');
    expect(resolveSavedWindowMonitor([], 'left-1920x1080')).toBeNull();
  });

  it('offers stable keys in the saved-window picker', () => {
    expect(savedWindowDisplayOptions(reordered)).toEqual([
      { value: '', label: 'Primary display' },
      { value: 'right-2560x1440', label: 'Right' },
      { value: 'left-1920x1080', label: 'Left' },
    ]);
    expect(savedWindowDisplayOptions([left])).toEqual([{ value: '', label: 'Left' }]);
  });

  it('wires the stable key into restore, save and the Settings picker', () => {
    const app = read('src/app/App.tsx');
    expect(app).toContain('resolveSavedWindowMonitor(ms, w.monitorKey)');
    expect(app).not.toContain("const num = w.monitorKey !== null && w.monitorKey !== '' ? Number(w.monitorKey) : NaN;");
    const library = read('src/library/Library.tsx');
    expect(library).toContain('monitorKey: monitor ? monitorKey(monitor) : null,');
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain('savedWindowDisplayOptions(monitors)');
  });
});

describe('PR 17 High: saved-variant local videos survive cleanup', () => {
  it('keeps a variant-only asset even when the imported source flag was missing or wrong', async () => {
    const fake = makeFakeIndexedDb();
    fake.stores.set('videos', new Map([['asset-var', { id: 'asset-var', name: 'night.mp4', type: 'video/mp4', blob: new Blob(['x']), addedAt: 1 }]]));
    vi.stubGlobal('indexedDB', fake);
    // Portable files may omit video.source (or carry a stale url flag) while the src is still asset://.
    const res = validateDesign({
      version: 1,
      id: 'design-variant-video',
      name: 'Variant Video',
      canvas: { width: 1920, height: 1080, background: { type: 'solid', color: '#000000' } },
      elements: [],
      variants: [
        {
          id: 'var-night',
          name: 'Night',
          durationSec: 60,
          elements: [],
          background: { type: 'video', color: '#000000', video: { src: 'asset://asset-var' } },
        },
      ],
    });
    expect(res.ok).toBe(true);
    const design = res.design!;
    // Validation normalizes a local asset reference to source 'file', which is the flag Inspector cleanup checks.
    expect(design.variants?.[0].background?.video.source).toBe('file');
    expect(design.variants?.[0].background?.video.src).toBe('asset://asset-var');
    expect(read('src/editor/Inspector.tsx')).toContain('d.variants?.forEach((v) => collectBg(v.background))');

    // Mirror Inspector's cleanup reference collection: it counts variants whose video has source 'file'.
    const refs = new Set<string>();
    for (const bg of [design.canvas.background, ...(design.variants ?? []).map((v) => v.background)]) {
      if (bg?.type === 'video' && bg.video.source === 'file') {
        const id = assetIdFromSrc(bg.video.src);
        if (id) refs.add(id);
      }
    }
    expect(Array.from(refs)).toEqual(['asset-var']);
    expect(await cleanupUnusedVideoAssets(refs)).toEqual([]);
    expect(fake.stores.get('videos')!.has('asset-var')).toBe(true);
    expect(getResolvedVideoAsset('asset://asset-var').status).not.toBe('missing');
  });

  it('normalizes an explicit url flag on an asset source but leaves remote sources on url', () => {
    const local = validateDesign({
      id: 'design-local',
      name: 'Local',
      canvas: { width: 1920, height: 1080, background: { type: 'video', color: '#000000', video: { source: 'url', src: 'asset://asset-local' } } },
      elements: [],
    }).design!;
    expect(local.canvas.background.video.source).toBe('file');
    const remote = validateDesign({
      id: 'design-remote',
      name: 'Remote',
      canvas: { width: 1920, height: 1080, background: { type: 'video', color: '#000000', video: { src: 'https://example.invalid/a.mp4' } } },
      elements: [],
    }).design!;
    expect(remote.canvas.background.video.source).toBe('url');
  });

});

describe('PR 16 Medium: failed video error stays visible instead of retrying in a loop', () => {
  it('clears a reported error only when the source changes, not when the kind becomes unreadable', () => {
    const bg = read('src/clock/Background.tsx');
    expect(bg).toContain("if (videoSrc) clearVideoAssetError(videoSrc);\n  }, [videoSrc]);");
    expect(bg).not.toContain("if (videoSrc) clearVideoAssetError(videoSrc);\n  }, [videoSrc, videoKind]);");
  });

  it('renders the unreadable message for a failed URL source', () => {
    const src = 'https://example.invalid/broken.mp4';
    reportVideoAssetError(src);
    const background = { ...defaultBackground(), type: 'video' as const, video: { ...defaultBackground().video, source: 'url' as const, src } };
    const html = renderToStaticMarkup(createElement(BackgroundView, { background, width: 320, height: 180 }));
    expect(html).toContain('fsc-bg-status');
    expect(html).toContain('Video cannot be read');
  });
});
