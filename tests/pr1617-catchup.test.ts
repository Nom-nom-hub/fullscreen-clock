import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  migrateSavedWindowKeys,
  resolveSavedWindowMonitor,
  savedWindowDisplayOptions,
  savedWindowDisplayValue,
  savedWindowRestoreTarget,
  upsertSavedWindow,
  type MonitorLike,
} from '../src/services/monitors';
import { cleanupUnusedVideoAssets, collectDesignVideoAssetIds, getResolvedVideoAsset, reportVideoAssetError, resetVideoAssetsForTests } from '../src/services/videoBackground';
import { validateDesign } from '../src/schema/validate';
import { defaultBackground } from '../src/schema/defaults';
import { BackgroundView } from '../src/clock/Background';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');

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
    expect(app).toContain('const target = savedWindowRestoreTarget(ms, w.monitorKey);');
    expect(app).toContain('openClockWindow(designId, target.monitorId, target.displayKey,');
    expect(app).toContain('migrateSavedWindowKeys(ms, latest.windows.saved)');
    expect(app).not.toContain("const num = w.monitorKey !== null && w.monitorKey !== '' ? Number(w.monitorKey) : NaN;");
    const library = read('src/library/Library.tsx');
    expect(library).toContain('monitorKey: monitor ? monitorKey(monitor) : null,');
    expect(library).toContain('upsertSavedWindow(monitors, app.settings.windows.saved, savedWindow)');
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain('savedWindowDisplayOptions(monitors)');
  });

  it('uses the reordered display and its slot id for the restore call', () => {
    expect(savedWindowRestoreTarget(reordered, 'left-1920x1080')).toMatchObject({
      monitor: { id: 1, name: 'Left' },
      monitorId: 1,
      displayKey: 'monitor-1',
    });
    expect(savedWindowRestoreTarget(reordered, 'right-2560x1440')).toMatchObject({ monitorId: 0, displayKey: 'monitor-0' });
    expect(savedWindowRestoreTarget([], 'left-1920x1080')).toEqual({ monitor: null, monitorId: null, displayKey: null });
  });

  it('maps legacy numeric saved keys into the picker and migrates them to stable keys', () => {
    expect(savedWindowDisplayValue(reordered, '1')).toBe('left-1920x1080');
    expect(savedWindowDisplayValue(reordered, '0')).toBe('right-2560x1440');
    expect(savedWindowDisplayValue(reordered, 'left-1920x1080')).toBe('left-1920x1080');
    expect(savedWindowDisplayValue(reordered, null)).toBe('');
    const saved = [{ id: 'legacy', designId: 'd1', monitorKey: '1', alwaysOnTop: false, clockTheme: 'auto' as const }];
    const migrated = migrateSavedWindowKeys(reordered, saved);
    expect(migrated[0].monitorKey).toBe('left-1920x1080');
    expect(migrateSavedWindowKeys(reordered, migrated)).toBe(migrated);
  });

  it('resaving replaces a legacy numeric entry for the same physical display', () => {
    const existing = { id: 'old', designId: 'd1', monitorKey: '1', alwaysOnTop: false, clockTheme: 'auto' as const };
    const other = { id: 'other', designId: 'd2', monitorKey: '1', alwaysOnTop: false, clockTheme: 'auto' as const };
    const next = { id: 'new', designId: 'd1', monitorKey: 'left-1920x1080', alwaysOnTop: true, clockTheme: 'auto' as const };
    expect(upsertSavedWindow(reordered, [existing, other], next)).toEqual([other, next]);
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
    expect(read('src/editor/Inspector.tsx')).toContain('collectDesignVideoAssetIds(d, refs)');

    // Use the same collector Inspector uses; it must keep variants whose video has source 'file'.
    const refs = collectDesignVideoAssetIds(design);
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
    const spaced = validateDesign({
      id: 'design-spaced',
      name: 'Spaced',
      canvas: { width: 1920, height: 1080, background: { type: 'video', color: '#000000', video: { src: '  asset://asset-space  ' } } },
      elements: [],
    }).design!;
    expect(spaced.canvas.background.video.source).toBe('file');
    expect(spaced.canvas.background.video.src).toBe('asset://asset-space');
  });

});

type BgProps = React.ComponentProps<typeof BackgroundView>;

/** Run the component with real hook order and effects, without needing a DOM. */
function renderBackgroundWithEffects(initialProps: BgProps) {
  const internals = (React as unknown as {
    __SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED: { ReactCurrentDispatcher: { current: unknown } };
  }).__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED;
  type Hook = { deps?: unknown[]; cleanup?: () => void } | unknown;
  const hooks: Hook[] = [];
  type Pending = { index: number; effect: () => void | (() => void); deps?: unknown[] };
  const pending: Pending[] = [];
  let cursor = 0;
  let dirty = false;
  const component = (BackgroundView as unknown as { type: (p: BgProps) => React.ReactElement }).type;
  const dispatcher = {
    useState(initial: unknown) {
      const i = cursor++;
      if (!(i in hooks)) hooks[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      const set = (v: unknown) => {
        const next = typeof v === 'function' ? (v as (p: unknown) => unknown)(hooks[i]) : v;
        if (!Object.is(hooks[i], next)) {
          hooks[i] = next;
          dirty = true;
        }
      };
      return [hooks[i], set];
    },
    useRef(initial: unknown) {
      const i = cursor++;
      if (!(i in hooks)) hooks[i] = { current: initial };
      return hooks[i];
    },
    useEffect(effect: () => void | (() => void), deps?: unknown[]) {
      const i = cursor++;
      const prev = hooks[i] as { deps?: unknown[]; cleanup?: () => void } | undefined;
      const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length || deps.some((d, j) => !Object.is(d, prev.deps![j]));
      hooks[i] = { deps: prev?.deps, cleanup: prev?.cleanup };
      if (changed) pending.push({ index: i, effect, deps });
    },
  };
  const renderOnce = (props: BgProps) => {
    cursor = 0;
    pending.length = 0;
    const previous = internals.ReactCurrentDispatcher.current;
    internals.ReactCurrentDispatcher.current = dispatcher;
    let tree: React.ReactElement;
    try {
      tree = component(props);
    } finally {
      internals.ReactCurrentDispatcher.current = previous;
    }
    for (const run of pending) {
      const prev = hooks[run.index] as { cleanup?: () => void } | undefined;
      if (prev?.cleanup) prev.cleanup();
      const cleanup = run.effect();
      hooks[run.index] = { deps: run.deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
    }
    return tree;
  };
  return {
    render(props = initialProps) {
      dirty = false;
      let tree = renderOnce(props);
      let guard = 0;
      while (dirty && guard < 10) {
        dirty = false;
        tree = renderOnce(props);
        guard += 1;
      }
      return tree;
    },
  };
}

function statusMessages(node: React.ReactNode): string[] {
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [];
  if (Array.isArray(node)) return node.flatMap((child) => statusMessages(child));
  if (React.isValidElement(node)) {
    const props = node.props as { className?: string; children?: React.ReactNode };
    const own = typeof props.className === 'string' && props.className.includes('fsc-bg-status') && typeof props.children === 'string' ? [props.children] : [];
    return [...own, ...statusMessages(props.children)];
  }
  return [];
}

describe('PR 16 Medium: failed video error stays visible instead of retrying in a loop', () => {
  it('clears a reported error only when the source changes, not when the kind becomes unreadable', () => {
    const bg = read('src/clock/Background.tsx');
    expect(bg).toContain("if (videoSrc) clearVideoAssetError(videoSrc);\n  }, [videoSrc]);");
    expect(bg).not.toContain("if (videoSrc) clearVideoAssetError(videoSrc);\n  }, [videoSrc, videoKind]);");
  });

  it('does not clear the error when the video kind changes to unreadable', () => {
    resetVideoAssetsForTests();
    const src = 'https://example.invalid/loop.mp4';
    const background = { ...defaultBackground(), type: 'video' as const, video: { ...defaultBackground().video, source: 'url' as const, src } };
    const view = renderBackgroundWithEffects({ background, width: 320, height: 180 });
    expect(statusMessages(view.render())).toEqual([]);
    // The video element reports an error after mount; the kind becomes unreadable.
    reportVideoAssetError(src);
    expect(getResolvedVideoAsset(src).status).toBe('unreadable');
    expect(statusMessages(view.render()).some((m) => m.includes('Video cannot be read'))).toBe(true);
    expect(getResolvedVideoAsset(src).status).toBe('unreadable');
    // Another render for the same source must keep the message, not clear the error and retry.
    expect(statusMessages(view.render()).some((m) => m.includes('Video cannot be read'))).toBe(true);
    expect(getResolvedVideoAsset(src).status).toBe('unreadable');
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
