import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { AppStore } from '../src/store/appStore';
import { createDesign, defaultBackground } from '../src/schema/defaults';
import { validateDesign } from '../src/schema/validate';
import { SCHEMA_VERSION, type Design } from '../src/schema/types';
import { exportDesign, exportDesigns, importDesignText, libraryCapacityError, MAX_LIBRARY_DESIGNS } from '../src/schema/io';
import { bytesToBase64, findPortableAssetRefs, MAX_PORTABLE_VIDEOS, portableTextByteLength, remapPortableAssets, validatePortableAssets, type PortableAsset } from '../src/schema/portable';
import { exportPortableDesign, exportPortableDesigns, exportPortableBundle, importPortableText } from '../src/services/portable';
import { cleanupUnusedVideoAssets, getResolvedVideoAsset, releasePortableVideoGuard, resetVideoAssetsForTests, storePortableVideoAsset, videoAssetSrc } from '../src/services/videoBackground';
import { createElement } from '../src/schema/defaults';

const mem = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() {
    return mem.size;
  },
} as Storage;

function mp4Bytes(extra = 0): Uint8Array {
  const bytes = new Uint8Array(24 + extra);
  bytes.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0, 0x69, 0x73, 0x6f, 0x6d, 0, 2, 0, 0], 0);
  for (let i = 0; i < extra; i++) bytes[24 + i] = i % 251;
  return bytes;
}

function webmBytes(): Uint8Array {
  return new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
}

const mp4Base64 = () => bytesToBase64(mp4Bytes());
const webmBase64 = () => bytesToBase64(webmBytes());

function makeFakeIndexedDb(opts: { failPutAt?: number } = {}) {
  const stores = new Map<string, Map<string, unknown>>();
  let puts = 0;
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
            puts++;
            if (opts.failPutAt !== undefined && puts === opts.failPutAt) {
              tx.error = new Error('disk full');
              queueMicrotask(() => tx.onerror?.());
              return { result: undefined, error: tx.error, onsuccess: undefined, onerror: undefined };
            }
            stores.get(n)?.set(rec.id, rec);
            const req = request<undefined>();
            queueMicrotask(() => tx.oncomplete?.());
            return req;
          },
          get: (id: string) => {
            const value = stores.get(n)?.get(id);
            return request<unknown>((r) => {
              r.result = value;
            });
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

function seedVideo(fake: ReturnType<typeof makeFakeIndexedDb>, id: string, bytes: Uint8Array, name: string, type = 'video/mp4') {
  const blob = new Blob([new Uint8Array(bytes)], { type });
  fake.stores.get('videos')!.set(id, { id, name, type, blob, addedAt: 1 });
}

function videoDesign(id = 'design-video', assetId = 'asset-orig'): Design {
  const d = createDesign('Video Design');
  d.id = id;
  d.origin = 'user';
  d.canvas.background = {
    ...defaultBackground(),
    type: 'video',
    video: {
      source: 'file',
      src: videoAssetSrc(assetId),
      assetId,
      name: 'clip.mp4',
      poster: 'data:image/jpeg;base64,' + bytesToBase64(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])),
      stillWhenReducedMotion: true,
      fit: 'cover',
      loop: true,
      muted: true,
      speed: 1,
      start: 0,
      opacity: 1,
    },
  };
  return d;
}

async function freshStore(): Promise<AppStore> {
  const s = new AppStore();
  await s.init();
  return s;
}

let fake: ReturnType<typeof makeFakeIndexedDb>;
const urlAny = URL as unknown as { createObjectURL?: unknown; revokeObjectURL?: unknown };
const oldCreate = urlAny.createObjectURL;
const oldRevoke = urlAny.revokeObjectURL;

beforeEach(() => {
  mem.clear();
  resetVideoAssetsForTests();
  fake = makeFakeIndexedDb();
  fake.stores.set('videos', new Map());
  vi.stubGlobal('indexedDB', fake);
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:portable-video'), configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
});

afterEach(() => {
  resetVideoAssetsForTests();
  vi.unstubAllGlobals();
  if (oldCreate === undefined) delete urlAny.createObjectURL;
  else Object.defineProperty(URL, 'createObjectURL', { value: oldCreate, configurable: true });
  if (oldRevoke === undefined) delete urlAny.revokeObjectURL;
  else Object.defineProperty(URL, 'revokeObjectURL', { value: oldRevoke, configurable: true });
});

describe('1.5.0 portable design export and import', () => {
  it('exports one design with its local video and imports it with a fresh asset reference', async () => {
    seedVideo(fake, 'asset-orig', mp4Bytes(64), 'clip.mp4');
    const design = videoDesign();
    const { text } = await exportPortableDesign(design);
    const parsed = JSON.parse(text);
    expect(parsed).toMatchObject({ app: 'fullscreen-clock', kind: 'design', schemaVersion: SCHEMA_VERSION });
    expect(parsed.assets).toHaveLength(1);
    expect(parsed).toMatchObject({ formatPolicy: 'preserve' });
    expect(parsed.assets[0]).toMatchObject({ id: 'asset-orig', kind: 'video', name: 'clip.mp4', type: 'video/mp4', bytes: 88 });
    expect(parsed.assets[0].dataBase64).toBe(bytesToBase64(mp4Bytes(64)));

    const target = await freshStore();
    const outcome = await importPortableText(text, target);
    expect(outcome.kind).toBe('design');
    expect(outcome.added).toHaveLength(1);
    const imported = outcome.added[0];
    expect(imported.origin).toBe('imported');
    expect(imported.name).toBe('Video Design');
    const video = imported.canvas.background.video;
    expect(video.src).toMatch(/^asset:\/\/asset-/);
    expect(video.src).not.toBe('asset://asset-orig');
    expect(video.assetId).toBe(video.src.replace('asset://', ''));
    expect(video.poster).toContain('data:image/jpeg;base64,');
    const rows = Array.from(fake.stores.get('videos')!.values()) as { id: string; name: string; blob: Blob }[];
    expect(rows.map((r) => r.id)).toEqual(expect.arrayContaining(['asset-orig', video.assetId!]));
    const stored = rows.find((r) => r.id === video.assetId)!;
    expect(stored.name).toBe('clip.mp4');
    expect(new Uint8Array(await stored.blob.arrayBuffer())).toEqual(mp4Bytes(64));
    expect(getResolvedVideoAsset(video.src!).status).toBe('ready');
  });

  it('exports and imports a set of designs, including variant backgrounds, in one file', async () => {
    seedVideo(fake, 'asset-a', webmBytes(), 'ambient.webm', 'video/webm');
    const a = videoDesign('design-a', 'asset-a');
    a.variants = [
      {
        id: 'var-a',
        name: 'Night',
        durationSec: 60,
        elements: [],
        background: { ...a.canvas.background },
      },
    ];
    const b = createDesign('Plain Design');
    b.id = 'design-b';
    b.origin = 'user';
    expect(findPortableAssetRefs([a, b])).toEqual(['asset-a']);
    const { text } = await exportPortableDesigns([a, b]);
    const parsed = JSON.parse(text);
    expect(parsed.kind).toBe('designs');
    expect(parsed.designs).toHaveLength(2);
    expect(parsed.assets).toHaveLength(1);
    expect(parsed.assets[0].name).toBe('ambient.webm');

    const target = await freshStore();
    const outcome = await importPortableText(text, target);
    expect(outcome.kind).toBe('designs');
    expect(outcome.added.map((d) => d.name).sort()).toEqual(['Plain Design', 'Video Design']);
    const imported = outcome.added.find((d) => d.name === 'Video Design')!;
    expect(imported.variants?.[0].background?.video.src).toBe(imported.canvas.background.video.src);
    expect(imported.variants?.[0].background?.video.assetId).toBe(imported.canvas.background.video.assetId);
  });

  it('rejects a broken or unsupported file with a plain error and changes nothing', async () => {
    const target = await freshStore();
    const before = target.state.designs.length;
    const badJson = await importPortableText('{not json', target).catch((e: Error) => e.message);
    expect(badJson).toBe('This is not valid JSON.');
    const plugin = await importPortableText(JSON.stringify({ app: 'fullscreen-clock', kind: 'plugin', id: 'x', designs: [] }), target).catch((e: Error) => e.message);
    expect(plugin).toMatch(/marketplace plugin package/i);
    const future = await importPortableText(JSON.stringify({ app: 'fullscreen-clock', kind: 'designs', schemaVersion: 4, designs: [videoDesign()] }), target).catch((e: Error) => e.message);
    expect(future).toMatch(/schema version 4/i);
    expect(target.state.designs.length).toBe(before);
    expect(fake.stores.get('videos')?.size ?? 0).toBe(0);
  });

  it('rejects a missing video asset instead of importing a design that points at nothing', async () => {
    const design = videoDesign('design-missing', 'asset-missing');
    const text = exportDesign(design);
    const res = importDesignText(text);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/video file that is not in this file/i);
    const target = await freshStore();
    await expect(importPortableText(text, target)).rejects.toThrow(/video file that is not in this file/i);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(0);
  });

  it('exports nothing when a referenced video is missing on this device', async () => {
    const target = await freshStore();
    await expect(exportPortableDesign(videoDesign('design-gone', 'asset-gone'))).rejects.toThrow(/missing on this device/i);
    expect(target.state.designs).toHaveLength(12);
  });

  it('validates video magic bytes, extension and base64 before any design is stored', async () => {
    const good: PortableAsset = { id: 'v1', kind: 'video', name: 'clip.mp4', type: 'video/mp4', dataBase64: mp4Base64(), bytes: 24 };
    const base = videoDesign('design-v1', 'v1');
    expect(validatePortableAssets([good]).ok).toBe(true);
    const wrongName: PortableAsset = { ...good, name: 'clip.webm', type: 'video/webm' };
    expect(validatePortableAssets([wrongName])).toMatchObject({ ok: false });
    if (!validatePortableAssets([wrongName]).ok) expect((validatePortableAssets([wrongName]) as { error: string }).error).toMatch(/does not contain a WebM video/i);
    const wrongMime: PortableAsset = { ...good, type: 'video/quicktime' };
    const wrongMimeRes = validatePortableAssets([wrongMime]);
    expect(wrongMimeRes.ok).toBe(false);
    if (!wrongMimeRes.ok) expect(wrongMimeRes.error).toMatch(/does not match its \.mp4 filename/i);
    const longName: PortableAsset = { ...good, name: 'a'.repeat(200) + '.mp4' };
    const longRes = validatePortableAssets([longName]);
    expect(longRes.ok).toBe(true);
    if (longRes.ok) {
      expect(longRes.assets[0].name.endsWith('.mp4')).toBe(true);
      expect(longRes.assets[0].name.length).toBeLessThanOrEqual(160);
    }
    expect(portableTextByteLength('aé')).toBe(3);
    const textBytes: PortableAsset = { ...good, name: 'notes.mp4', dataBase64: bytesToBase64(new TextEncoder().encode('not a video at all')) };
    const res = importDesignText(exportDesigns([base], [textBytes]));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/not a readable MP4, WebM or MOV video/i);
    const exe: PortableAsset = { ...good, name: 'virus.exe' };
    const res2 = importDesignText(exportDesigns([base], [exe]));
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.error).toMatch(/not an MP4, WebM or MOV video/i);
    const badBase64: PortableAsset = { ...good, dataBase64: '***not-base64***' };
    const res3 = importDesignText(exportDesigns([base], [badBase64]));
    expect(res3.ok).toBe(false);
    if (!res3.ok) expect(res3.error).toMatch(/not valid base64/i);
    const image = { ...good, kind: 'image', name: 'photo.png' } as unknown as PortableAsset;
    const res4 = importDesignText(exportDesigns([base], [image]));
    expect(res4.ok).toBe(false);
    if (!res4.ok) expect(res4.error).toMatch(/unsupported asset type/i);
    const target = await freshStore();
    await expect(importPortableText(exportDesigns([base], [textBytes]), target)).rejects.toThrow();
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(0);
    expect(fake.stores.get('videos')?.size ?? 0).toBe(0);
  });

  it('validates embedded images and rejects broken image data', () => {
    const broken = createDesign('Broken Image');
    broken.id = 'design-broken-image';
    broken.canvas.background = {
      ...defaultBackground(),
      type: 'image',
      image: { ...defaultBackground().image, src: 'data:image/png;base64,' + bytesToBase64(new TextEncoder().encode('not a png')) },
    };
    const res = importDesignText(exportDesigns([broken]));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/not a readable PNG image/i);

    const safe = createDesign('Good Image');
    safe.id = 'design-good-image';
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    safe.canvas.background = {
      ...defaultBackground(),
      type: 'image',
      image: { ...defaultBackground().image, src: 'data:image/png;base64,' + bytesToBase64(png) },
    };
    const ok = importDesignText(exportDesigns([safe]));
    expect(ok.ok).toBe(true);
  });

  it('rolls back stored videos and adds no designs when storing the second video fails', async () => {
    fake = makeFakeIndexedDb({ failPutAt: 2 });
    vi.stubGlobal('indexedDB', fake);
    // Existing asset can still be read only if the fake store has it; build the portable text directly.
    const a = videoDesign('design-v1', 'v1');
    const b = videoDesign('design-v2', 'v2');
    const asset = (id: string) => ({ id, kind: 'video' as const, name: `${id}.mp4`, type: 'video/mp4', dataBase64: mp4Base64(), bytes: 24 });
    const text = exportDesigns([a, b], [asset('v1'), asset('v2')]);
    const target = await freshStore();
    const before = target.state.designs.length;
    await expect(importPortableText(text, target)).rejects.toThrow(/Nothing was imported/i);
    expect(target.state.designs.length).toBe(before);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(0);
    expect(fake.stores.get('videos')!.size).toBe(0);
  });

  it('refuses to exceed the honest custom design limit and keeps the count accurate', async () => {
    expect(MAX_LIBRARY_DESIGNS).toBe(200);
    expect(libraryCapacityError(0, 200)).toBeNull();
    expect(libraryCapacityError(0, 201)).toMatch(/200 custom designs/);
    expect(libraryCapacityError(199, 2)).toMatch(/room for 1 more/);
    const target = await freshStore();
    const template = createDesign('Bulk');
    template.origin = 'user';
    const bulk: Design[] = [];
    for (let i = 0; i < MAX_LIBRARY_DESIGNS; i++) {
      const d = JSON.parse(JSON.stringify(template)) as Design;
      d.id = `design-bulk-${i}`;
      d.name = `Bulk ${i}`;
      bulk.push(d);
    }
    target.importDesigns(bulk);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(MAX_LIBRARY_DESIGNS);
    const extra = createDesign('One Too Many');
    extra.origin = 'user';
    extra.id = 'design-extra';
    const res = importDesignText(exportDesigns([extra]));
    expect(res.ok).toBe(true);
    const before = target.state.designs.length;
    await expect(importPortableText(exportDesigns([extra]), target)).rejects.toThrow(/library has 200 of 200 custom designs/i);
    expect(target.state.designs.length).toBe(before);

    const tooMany = exportDesigns(Array.from({ length: MAX_LIBRARY_DESIGNS + 1 }, (_, i) => ({ ...extra, id: `design-many-${i}` })));
    const tooManyRes = importDesignText(tooMany);
    expect(tooManyRes.ok).toBe(false);
    if (!tooManyRes.ok) expect(tooManyRes.error).toMatch(/at most 200 designs at a time/i);
  });

  it('a pre-1.5 file with a fixed 24h format inherits Settings, while a 1.5 export keeps a deliberate format', () => {
    const legacy = createDesign('Legacy Fixed');
    legacy.id = 'design-legacy';
    legacy.origin = 'user';
    legacy.elements = [createElement('digital-clock', { hourCycle: '24h' })];
    const legacyText = JSON.stringify({ app: 'fullscreen-clock', kind: 'design', schemaVersion: 1, exportedAt: '2024-01-01T00:00:00.000Z', design: legacy });
    const oldRes = importDesignText(legacyText);
    expect(oldRes.ok).toBe(true);
    if (oldRes.ok) expect(oldRes.designs[0].elements[0].config.hourCycle).toBe('inherit');

    const modern = createDesign('My Own Format');
    modern.id = 'design-own';
    modern.origin = 'user';
    modern.elements = [createElement('digital-clock', { hourCycle: '24h' })];
    const modernRes = importDesignText(exportDesign(modern));
    expect(modernRes.ok).toBe(true);
    if (modernRes.ok) expect(modernRes.designs[0].elements[0].config.hourCycle).toBe('24h');
  });

  it('rejects remote images and videos in portable files and stops an export that cannot be portable', async () => {
    const remoteImage = createDesign('Remote Image');
    remoteImage.id = 'design-remote-image';
    remoteImage.canvas.background = {
      ...defaultBackground(),
      type: 'image',
      image: { ...defaultBackground().image, src: 'https://example.invalid/photo.png' },
    };
    const res = importDesignText(exportDesigns([remoteImage]));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/must be embedded in the file/i);
    await expect(exportPortableDesign(remoteImage)).rejects.toThrow(/must be embedded in the file/i);

    const remoteVideo = createDesign('Remote Video');
    remoteVideo.id = 'design-remote-video';
    remoteVideo.canvas.background = {
      ...defaultBackground(),
      type: 'video',
      video: {
        source: 'url',
        src: 'https://example.invalid/clip.mp4',
        stillWhenReducedMotion: true,
        fit: 'cover',
        loop: true,
        muted: true,
        speed: 1,
        start: 0,
        opacity: 1,
      },
    };
    const videoRes = importDesignText(exportDesigns([remoteVideo]));
    expect(videoRes.ok).toBe(false);
    if (!videoRes.ok) expect(videoRes.error).toMatch(/remote video/i);
    const target = await freshStore();
    await expect(importPortableText(exportDesigns([remoteVideo]), target)).rejects.toThrow(/remote video/i);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(0);
  });

  it('refuses exports over the 40-video or 200-design import limits before writing a file', async () => {
    const tooManyVideos: Design[] = [];
    for (let i = 0; i <= MAX_PORTABLE_VIDEOS; i++) tooManyVideos.push(videoDesign(`design-many-${i}`, `asset-many-${i}`));
    await expect(exportPortableDesigns(tooManyVideos)).rejects.toThrow(/at most 40/i);
    const manyDesigns = Array.from({ length: MAX_LIBRARY_DESIGNS + 1 }, (_, i) => {
      const d = createDesign(`Plain ${i}`);
      d.id = `design-plain-${i}`;
      d.origin = 'user';
      return d;
    });
    await expect(exportPortableDesigns(manyDesigns)).rejects.toThrow(/at most 200 designs/i);
  });

  it('restores collections with only their own designs and keeps the bundle rollback path clean', async () => {
    const a = createDesign('Alpha');
    a.id = 'design-alpha';
    a.origin = 'user';
    const b = createDesign('Beta');
    b.id = 'design-beta';
    b.origin = 'user';
    const bundle = JSON.parse(exportDesigns([a, b]));
    bundle.kind = 'bundle';
    bundle.collections = [{ id: 'col-old-a', name: 'Only Alpha', designIds: ['design-alpha'], createdAt: '2025-01-01T00:00:00.000Z' }];
    const target = await freshStore();
    const outcome = await importPortableText(JSON.stringify(bundle), target);
    const col = target.state.collections.find((c) => c.name === 'Only Alpha')!;
    const alpha = outcome.added.find((d) => d.name === 'Alpha')!;
    const beta = outcome.added.find((d) => d.name === 'Beta')!;
    expect(col.designIds).toEqual([alpha.id]);
    expect(col.designIds).not.toContain(beta.id);

    // If saving fails after the designs were added, the store and stored video are restored.
    mem.clear();
    const withVideo = await freshStore();
    const v = videoDesign('design-save-fail', 'v-fail');
    const asset: PortableAsset = { id: 'v-fail', kind: 'video', name: 'clip.mp4', type: 'video/mp4', dataBase64: mp4Base64(), bytes: 24 };
    const text = exportDesigns([v], [asset]);
    withVideo.persistNow = async () => false;
    await expect(importPortableText(text, withVideo)).rejects.toThrow(/Nothing was imported/i);
    expect(withVideo.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(0);
    expect(withVideo.state.collections).toHaveLength(0);
    expect(fake.stores.get('videos')?.size ?? 0).toBe(0);
    expect([...mem.keys()].some((k) => k.startsWith('fsc.videoPendingImport') || k.startsWith('fsc.videoImportActive'))).toBe(false);
  });

  it('keeps an imported video safe from cleanup until the import commits or rolls back', async () => {
    const saved = await storePortableVideoAsset({ id: 'pending-1', name: 'clip.mp4', type: 'video/mp4', dataBase64: mp4Base64() });
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([]);
    expect(fake.stores.get('videos')!.has(saved.id)).toBe(true);
    releasePortableVideoGuard(saved.id);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([saved.id]);
    expect(fake.stores.get('videos')!.has(saved.id)).toBe(false);
  });

  it('keeps the library limit honest for new, duplicate and save-as-new actions', async () => {
    const target = await freshStore();
    const template = createDesign('Bulk');
    template.origin = 'user';
    const bulk: Design[] = [];
    for (let i = 0; i < MAX_LIBRARY_DESIGNS; i++) {
      const d = JSON.parse(JSON.stringify(template)) as Design;
      d.id = `design-at-cap-${i}`;
      d.name = `At Cap ${i}`;
      bulk.push(d);
    }
    target.importDesigns(bulk);
    expect(target.createBlankDesign('One Too Many')).toBeNull();
    expect(target.duplicateDesign('design-at-cap-0')).toBeNull();
    expect(target.saveDesign({ ...bulk[0], name: 'Saved As New' }, { asNew: true, silent: true })).toBeNull();
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(MAX_LIBRARY_DESIGNS);
  });

  it('rejects invalid bundle alarm labels before storing videos or changing the library', async () => {
    const v = videoDesign('design-bad-alarm', 'v-bad-alarm');
    const asset: PortableAsset = { id: 'v-bad-alarm', kind: 'video', name: 'clip.mp4', type: 'video/mp4', dataBase64: mp4Base64(), bytes: 24 };
    const bundle = JSON.parse(exportDesigns([v], [asset]));
    bundle.kind = 'bundle';
    bundle.alarms = [{ time: '07:00', label: { x: 1 }, days: [1], sound: 'chime' }];
    const target = await freshStore();
    await expect(importPortableText(JSON.stringify(bundle), target)).rejects.toThrow(/invalid label/i);
    expect(target.state.designs.filter((d) => d.origin !== 'builtin')).toHaveLength(0);
    expect(fake.stores.get('videos')?.size ?? 0).toBe(0);
  });

  it('rejects an inline video that the design schema would truncate', () => {
    const d = createDesign('Inline Video');
    d.id = 'design-inline-video';
    d.canvas.background = {
      ...defaultBackground(),
      type: 'video',
      video: {
        source: 'url',
        src: 'data:video/mp4;base64,' + 'A'.repeat(4_000_000),
        stillWhenReducedMotion: true,
        fit: 'cover',
        loop: true,
        muted: true,
        speed: 1,
        start: 0,
        opacity: 1,
      },
    };
    const res = importDesignText(exportDesigns([d]));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/embedded video that is too large/i);
  });

  it('bundles keep their own format marker and export function names are wired', async () => {
    const d = createDesign('Bundle Design');
    d.id = 'design-bundle';
    d.origin = 'user';
    const { text } = await exportPortableBundle([d], {});
    expect(JSON.parse(text)).toMatchObject({ kind: 'bundle', formatPolicy: 'preserve' });
  });

  it('remaps base and variant asset references without mutating the input', () => {
    const d = videoDesign('design-remap', 'old');
    d.variants = [{ id: 'v', name: 'V', durationSec: 60, elements: [], background: { ...d.canvas.background } }];
    const out = remapPortableAssets([d], new Map([['old', 'new']]));
    expect(out[0].canvas.background.video.src).toBe('asset://new');
    expect(out[0].variants?.[0].background?.video.assetId).toBe('new');
    expect(d.canvas.background.video.src).toBe('asset://old');
    expect(validateDesign(out[0]).ok).toBe(true);
  });

  it('Library and Settings use the portable pipeline and state the limit', () => {
    const library = [readFileSync('src/library/Library.tsx', 'utf8'), readFileSync('src/library/LibraryDialogs.tsx', 'utf8')].join('\n');
    expect(library).toContain('exportPortableDesign');
    expect(library).toContain('exportPortableDesigns');
    expect(library).toContain('importPortableText');
    expect(library).toContain('Export set…');
    expect(library).toContain('200 custom designs');
    const settings = readFileSync('src/settings/Settings.tsx', 'utf8');
    // 1.13.0 full backup replaced the portable bundle export in Settings; design files still use the portable import pipeline.
    expect(settings).toContain('buildFullBackup');
    expect(settings).toContain('previewFullBackup');
    expect(settings).toContain('importPortableText');
  });
});
