import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bytesToBase64 } from '../src/schema/portable';

const state = vi.hoisted(() => ({
  assets: new Map<string, { id: string; name: string; kind: string; fileName: string; filePath: string; createdAt: string }>(),
  deleted: [] as string[],
  guardSeenAtUrl: false,
  mem: new Map<string, string>(),
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (filePath: string) => {
    const raw = state.mem.get('fsc.videoPendingImports.v1') ?? '';
    state.guardSeenAtUrl = raw.includes('asset-guard');
    return `asset://localhost/${filePath}`;
  },
}));

vi.mock('../src/services/desktop', () => ({
  isDesktop: () => true,
  saveVideoAsset: vi.fn(async (name: string) => {
    const row = { id: 'asset-guard', name, kind: 'video', fileName: name, filePath: `/assets/${name}`, createdAt: new Date().toISOString() };
    state.assets.set(row.id, row);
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

beforeEach(() => {
  state.assets.clear();
  state.deleted.length = 0;
  state.guardSeenAtUrl = false;
  state.mem.clear();
  resetVideoAssetsForTests();
});

afterEach(() => {
  resetVideoAssetsForTests();
});

describe('PR 17 High: cleanup cannot delete a video that an import is still writing', () => {
  it('writes the shared guard before the saved desktop asset is resolved or exposed to cleanup', async () => {
    const saved = await storePortableVideoAsset({ id: 'pending-guard', name: 'clip.mp4', type: 'video/mp4', dataBase64: mp4Base64() });
    expect(saved).toEqual({ id: 'asset-guard', src: 'asset://asset-guard' });
    // The asset URL is resolved asynchronously; the guard must already be shared at that point.
    expect(state.guardSeenAtUrl).toBe(true);
    expect(state.mem.get('fsc.videoPendingImports.v1') ?? '').toContain('asset-guard');
    // Another window running cleanup now must keep the in-flight file.
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual([]);
    expect(state.deleted).toEqual([]);
    expect(state.assets.has('asset-guard')).toBe(true);

    releasePortableVideoGuard(saved.id);
    expect(await cleanupUnusedVideoAssets(new Set())).toEqual(['asset-guard']);
    expect(state.assets.has('asset-guard')).toBe(false);
  });
});
