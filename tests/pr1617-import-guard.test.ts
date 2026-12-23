import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bytesToBase64 } from '../src/schema/portable';

const state = vi.hoisted(() => ({
  assets: new Map<string, { id: string; name: string; kind: string; fileName: string; filePath: string; createdAt: string }>(),
  deleted: [] as string[],
  guardSeenAtUrl: false,
  mem: new Map<string, string>(),
  ids: [] as string[],
  saveGate: null as { started: () => void; wait: Promise<void> } | null,
  importGate: null as { started: () => void; wait: Promise<void> } | null,
}));

vi.mock('@tauri-apps/api/core', async () => {
  state.importGate?.started();
  if (state.importGate) await state.importGate.wait;
  return {
    convertFileSrc: (filePath: string) => {
      state.guardSeenAtUrl = state.mem.has('fsc.videoPendingImport.v1.asset-guard');
      return `asset://localhost/${filePath}`;
    },
  };
});

vi.mock('../src/services/desktop', () => ({
  isDesktop: () => true,
  saveVideoAsset: vi.fn(async (name: string) => {
    const id = state.ids.shift() ?? 'asset-guard';
    const row = { id, name, kind: 'video', fileName: name, filePath: `/assets/${name}`, createdAt: new Date().toISOString() };
    state.assets.set(row.id, row);
    if (state.saveGate) {
      // The shell has registered the asset now; the importing window has not received its id yet.
      state.saveGate.started();
      await state.saveGate.wait;
    }
    return row;
  }),
  listVideoAssetsStrict: vi.fn(async () => Array.from(state.assets.values())),
  deleteVideoAsset: vi.fn(async (id: string) => {
    state.assets.delete(id);
    state.deleted.push(id);
  }),
}));

import { cleanupUnusedVideoAssets, releasePortableVideoGuard, resetVideoAssetsForTests, storePortableVideoAsset } from '../src/services/videoBackground';

(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (state.mem.has(k) ? state.mem.get(k)! : null),
  setItem: (k: string, v: string) => void state.mem.set(k, String(v)),
  removeItem: (k: string) => void state.mem.delete(k),
  clear: () => state.mem.clear(),
  key: (i: number) => Array.from(state.mem.keys())[i] ?? null,
  get length() {
    return state.mem.size;
  },
} as Storage;

const mp4Base64 = () => bytesToBase64(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]));

function deferred() {
  let resolve!: () => void;
  let markStarted!: () => void;
  const wait = new Promise<void>((r) => {
    resolve = r;
  });
  const started = new Promise<void>((r) => {
    markStarted = r;
  });
  return { wait, started, resolve, markStarted };
}

beforeEach(() => {
  state.assets.clear();
  state.deleted.length = 0;
  state.guardSeenAtUrl = false;
  state.mem.clear();
  state.ids = [];
  state.saveGate = null;
  state.importGate = null;
  resetVideoAssetsForTests();
});

afterEach(() => {
  resetVideoAssetsForTests();
});

describe('PR 17 High: cleanup cannot delete a video that an import is still writing', () => {
  it('writes the shared guard before the saved desktop asset is resolved or exposed to cleanup', async () => {
    const importGate = deferred();
    state.importGate = { started: importGate.markStarted, wait: importGate.wait };
    const pending = storePortableVideoAsset({ id: 'pending-guard', name: 'clip.mp4', type: 'video/mp4', dataBase64: mp4Base64() });

    // Pause the async module import and run cleanup in another window during that await.
    await importGate.started;
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([]);
    expect(state.deleted).toEqual([]);
    expect(state.assets.has('asset-guard')).toBe(true);
    importGate.resolve();

    const saved = await pending;
    expect(saved).toEqual({ id: 'asset-guard', src: 'asset://asset-guard' });
    expect(state.guardSeenAtUrl).toBe(true);
    expect(state.mem.has('fsc.videoPendingImport.v1.asset-guard')).toBe(true);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([]);
    expect(state.assets.has('asset-guard')).toBe(true);

    releasePortableVideoGuard(saved.id);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual(['asset-guard']);
    expect(state.assets.has('asset-guard')).toBe(false);
  });

  it('protects the desktop asset from cleanup from the moment the shell registers it', async () => {
    const saveGate = deferred();
    state.saveGate = { started: saveGate.markStarted, wait: saveGate.wait };
    const pending = storePortableVideoAsset({ id: 'save-race', name: 'clip.mp4', type: 'video/mp4', dataBase64: mp4Base64() });

    // The shell already saved the file and listed it, but the importing window is still awaiting the save result.
    await saveGate.started;
    expect(state.assets.has('asset-guard')).toBe(true);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([]);
    expect(state.deleted).toEqual([]);
    saveGate.resolve();

    const saved = await pending;
    expect(state.mem.has('fsc.videoPendingImport.v1.asset-guard')).toBe(true);
    expect([...state.mem.keys()].some((k) => k.startsWith('fsc.videoImportActive'))).toBe(false);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([]);
    releasePortableVideoGuard(saved.id);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual(['asset-guard']);
  });

  it('keeps separate guard entries when two imports are marked before either commits', async () => {
    state.ids = ['asset-a', 'asset-b'];
    const a = await storePortableVideoAsset({ id: 'pending-a', name: 'a.mp4', type: 'video/mp4', dataBase64: mp4Base64() });
    const b = await storePortableVideoAsset({ id: 'pending-b', name: 'b.mp4', type: 'video/mp4', dataBase64: mp4Base64() });
    expect(state.mem.has('fsc.videoPendingImport.v1.asset-a')).toBe(true);
    expect(state.mem.has('fsc.videoPendingImport.v1.asset-b')).toBe(true);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([]);

    releasePortableVideoGuard(a.id);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual(['asset-a']);
    expect(state.assets.has('asset-b')).toBe(true);

    releasePortableVideoGuard(b.id);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual(['asset-b']);
  });
});
