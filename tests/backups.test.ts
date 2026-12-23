import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppStore, HOUR_CYCLE_ALL_MIGRATION, HOUR_CYCLE_MIGRATION } from '../src/store/appStore';
import { BACKUPS_MIGRATION, DISPLAYS_MIGRATION, PLAYLISTS_MIGRATION } from '../src/services/playlist';
import { webAdapter, desktopAdapter, type PersistedState, type SaveOptions } from '../src/storage/state';
import { backupId, isPersistedStateShaped, pickRecoverableBackup, pruneBackups, shouldAutoBackup } from '../src/services/backups';
import type { BackupMeta } from '../src/schema/types';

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

async function fresh(): Promise<AppStore> {
  const s = new AppStore();
  await s.init();
  return s;
}

beforeEach(() => {
  mem.clear();
});

describe('backup helpers', () => {
  it('builds stable backup ids', () => {
    expect(backupId(1700000000000, 'auto')).toBe('backup-1700000000000-auto');
    expect(backupId(12.7, 'manual')).toBe('backup-12-manual');
    expect(backupId(-5, 'pre-restore')).toBe('backup-0-pre-restore');
  });

  it('prunes to the newest N backups, always keeping at least one', () => {
    const items = [5, 4, 3, 2, 1].map((n) => ({ meta: { id: `b${n}` } as BackupMeta }));
    expect(pruneBackups(items, 3).map((i) => i.meta.id)).toEqual(['b5', 'b4', 'b3']);
    expect(pruneBackups(items, 0).map((i) => i.meta.id)).toEqual(['b5']);
    expect(pruneBackups(items, NaN).map((i) => i.meta.id)).toEqual(['b5']);
  });

  it('recognises the persisted state shape', () => {
    expect(isPersistedStateShaped({ version: 1, designs: [], settings: {} })).toBe(true);
    expect(isPersistedStateShaped({ version: 2, designs: [], settings: {} })).toBe(false);
    expect(isPersistedStateShaped({ version: 1, designs: 'x', settings: {} })).toBe(false);
    expect(isPersistedStateShaped({ version: 1, designs: [] })).toBe(false);
    expect(isPersistedStateShaped(null)).toBe(false);
    expect(isPersistedStateShaped([])).toBe(false);
  });

  it('picks the first recoverable backup', () => {
    const good = { version: 1 as const, designs: [], settings: {} as never, alarms: [], collections: [], favorites: [] };
    expect(pickRecoverableBackup([null, { version: 2 } as never, good])).toBe(good);
    expect(pickRecoverableBackup([null, undefined])).toBeNull();
  });

  it('decides when an automatic backup is due', () => {
    const now = 10_000_000;
    expect(shouldAutoBackup(null, now, 15, false, false)).toBe(false);
    expect(shouldAutoBackup(null, now, 15, false, true)).toBe(true);
    expect(shouldAutoBackup(now - 60_000, now, 15, true, true)).toBe(false);
    expect(shouldAutoBackup(now - 60_000, now, 15, false, true)).toBe(false);
    expect(shouldAutoBackup(now - 16 * 60_000, now, 15, true, true)).toBe(true);
    expect(shouldAutoBackup(now - 16 * 60_000, now, 15, true, false)).toBe(false);
  });
});

describe('web adapter backups', () => {
  const state = (designName: string) => ({
    version: 1 as const,
    designs: [{ id: 'design-1', name: designName } as never],
    settings: {} as never,
    alarms: [],
    collections: [],
    favorites: [],
  });

  it('creates, lists, reads and deletes backups', async () => {
    const meta = await webAdapter.createBackup(state('One'), 'manual', 10);
    expect(meta).not.toBeNull();
    expect(meta!.id).toMatch(/^backup-\d+-manual$/);
    expect(meta!.designs).toBe(1);
    expect(meta!.size).toBeGreaterThan(0);
    expect(await webAdapter.listBackups()).toHaveLength(1);
    const read = await webAdapter.readBackup(meta!.id);
    expect(read?.designs[0].name).toBe('One');
    expect(await webAdapter.readBackup('missing')).toBeNull();
    await webAdapter.deleteBackup(meta!.id);
    expect(await webAdapter.listBackups()).toHaveLength(0);
  });

  it('keeps only the newest backups up to keep', async () => {
    const metas: BackupMeta[] = [];
    for (let i = 0; i < 5; i++) {
      const m = await webAdapter.createBackup(state(`Design ${i}`), 'auto', 3);
      metas.push(m!);
      if (i < 4) await new Promise((r) => setTimeout(r, 3));
    }
    const list = await webAdapter.listBackups();
    expect(list).toHaveLength(3);
    expect(list[0].id).toBe(metas[4].id); // newest first
    expect(list.map((m) => m.id)).not.toContain(metas[0].id);
    const kept = await webAdapter.readBackup(list[0].id);
    expect(kept?.designs[0].name).toBe('Design 4');
  });
});

describe('app store backups and recovery', () => {
  it('creates a manual backup and records lastBackupAt', async () => {
    const s = await fresh();
    s.createBlankDesign('Mine');
    const meta = await s.createBackup('manual');
    expect(meta).not.toBeNull();
    expect(await s.listBackups()).toHaveLength(1);
    expect(typeof s.state.lastBackupAt).toBe('number');
    await s.deleteBackup(meta!.id);
    expect(await s.listBackups()).toHaveLength(0);
  });

  it('auto backups run on the first tick and then only after the interval with changes', async () => {
    const s = await fresh();
    s.createBlankDesign('Mine');
    await s.autoBackupTick();
    expect(await s.listBackups()).toHaveLength(1);
    const first = (await s.listBackups())[0];

    s.createBlankDesign('Second');
    await s.autoBackupTick(); // too soon
    expect(await s.listBackups()).toHaveLength(1);

    s.state = { ...s.state, lastBackupAt: Date.now() - 60 * 60_000 };
    await s.autoBackupTick();
    expect(await s.listBackups()).toHaveLength(2);
    expect((await s.listBackups())[0].id).not.toBe(first.id);
  });

  it('does not auto-backup when automatic backups are off', async () => {
    const s = await fresh();
    s.createBlankDesign('Mine');
    s.updateSettings({ backups: { auto: false, intervalMinutes: 15, keep: 10, maxTotalMB: 50 } });
    await s.autoBackupTick();
    expect(await s.listBackups()).toHaveLength(0);
  });

  it('restores a backup and takes a safety backup first', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Original')!;
    const backup = await s.createBackup('manual');
    s.createBlankDesign('Later');
    expect(s.state.designs.some((d) => d.name === 'Later')).toBe(true);

    const ok = await s.restoreBackup(backup!.id);
    expect(ok).toBe(true);
    expect(s.state.designs.some((d) => d.name === 'Later')).toBe(false);
    expect(s.state.designs.some((d) => d.name === 'Original')).toBe(true);
    expect(s.state.designs.some((d) => d.id === mine.id)).toBe(true);
    const list = await s.listBackups();
    expect(list.some((m) => m.reason === 'pre-restore')).toBe(true);
    expect(await s.restoreBackup('does-not-exist')).toBe(false);
  });

  it('recovers the newest backup when the saved state is corrupt', async () => {
    const s1 = await fresh();
    s1.createBlankDesign('Keep Me');
    await s1.persistNow();
    await s1.createBackup('manual');

    mem.set('fsc.state.v1', '{broken json');
    const s2 = new AppStore();
    await s2.init();
    expect(s2.state.recoveredFromBackup).toBe(true);
    expect(s2.state.designs.some((d) => d.name === 'Keep Me')).toBe(true);
    expect(s2.state.designs.filter((d) => d.origin === 'builtin')).toHaveLength(12);
    expect(typeof s2.state.lastBackupAt).toBe('number');
  });

  it('boots clean when there is no backup to recover', async () => {
    mem.set('fsc.state.v1', '{broken json');
    const s = await fresh();
    expect(s.state.recoveredFromBackup).toBe(false);
    expect(s.state.designs).toHaveLength(12);
  });
});

describe('stale desktop saves keep local edits, fail restores and force backup recovery', () => {
  type WinLike = { __TAURI_INTERNALS__?: unknown; setTimeout?: (fn: () => void, ms: number) => number };
  const g = globalThis as unknown as { window?: WinLike };
  const prevWindow = g.window;
  const originals = {
    load: desktopAdapter.load,
    save: desktopAdapter.save,
    listBackups: desktopAdapter.listBackups,
    createBackup: desktopAdapter.createBackup,
    readBackup: desktopAdapter.readBackup,
    deleteBackup: desktopAdapter.deleteBackup,
  };
  const state = (designs: unknown[], revision: number): PersistedState => ({
    version: 1,
    designs: designs as never,
    settings: {} as never,
    alarms: [],
    collections: [],
    favorites: [],
    revision,
    migrations: [HOUR_CYCLE_MIGRATION, HOUR_CYCLE_ALL_MIGRATION, PLAYLISTS_MIGRATION, DISPLAYS_MIGRATION, BACKUPS_MIGRATION],
  });

  beforeEach(() => {
    g.window = { __TAURI_INTERNALS__: {}, setTimeout: () => 0 };
  });

  afterEach(() => {
    Object.assign(desktopAdapter, originals);
    g.window = prevWindow;
  });

  it('merges edits made while a save is in flight and persists them on the newer revision', async () => {
    const baseDesign = { id: 'design-base', name: 'Base', origin: 'user', elements: [] };
    const remoteDesign = { id: 'design-remote', name: 'Remote Edit', origin: 'user', elements: [] };
    const savedPayloads: Array<{ state: PersistedState; opts?: SaveOptions }> = [];
    let releaseBlocked: () => void = () => undefined;
    const blocked = new Promise<void>((r) => {
      releaseBlocked = r;
    });
    desktopAdapter.load = async () => state([baseDesign], 1);
    desktopAdapter.save = async (payload, opts) => {
      savedPayloads.push({ state: JSON.parse(JSON.stringify(payload)), opts });
      if (savedPayloads.length === 1) {
        await blocked;
        return { saved: false, revision: 2 };
      }
      return { saved: true, revision: 3 };
    };
    const s = new AppStore();
    await s.init();
    expect(s.state.revision).toBe(1);

    const firstSave = s.persistNow();
    await Promise.resolve();
    // Local edit after the payload was captured, while the save is waiting.
    const local = s.createBlankDesign('Local Edit')!;
    expect(local.name).toBe('Local Edit');
    // The first save comes back stale because another window saved revision 2.
    desktopAdapter.load = async () => state([baseDesign, remoteDesign], 2);
    releaseBlocked();
    const ok = await firstSave;
    expect(ok).toBe(true);
    expect(savedPayloads).toHaveLength(2);
    expect(savedPayloads[0].state.revision).toBe(1);
    // The retried save is based on revision 2 and carries both the remote and local designs.
    expect(savedPayloads[1].state.revision).toBe(2);
    expect(savedPayloads[1].state.designs.map((d) => d.name).sort()).toEqual(['Base', 'Local Edit', 'Remote Edit']);
    expect(s.state.revision).toBe(3);
    expect(s.state.designs.map((d) => d.name)).toEqual(expect.arrayContaining(['Base', 'Local Edit', 'Remote Edit']));
  });

  it('serializes overlapping saves from the same window so the second adopts the new revision', async () => {
    const baseDesign = { id: 'design-base', name: 'Base', origin: 'user', elements: [] };
    const savedPayloads: Array<{ state: PersistedState; opts?: SaveOptions }> = [];
    let releaseFirst: () => void = () => undefined;
    const blocked = new Promise<void>((r) => {
      releaseFirst = r;
    });
    desktopAdapter.load = async () => state([baseDesign], 1);
    desktopAdapter.save = async (payload, opts) => {
      savedPayloads.push({ state: JSON.parse(JSON.stringify(payload)), opts });
      if (savedPayloads.length === 1) {
        await blocked;
        return { saved: true, revision: 2 };
      }
      return { saved: true, revision: 3 };
    };
    const s = new AppStore();
    await s.init();
    const first = s.persistNow();
    await Promise.resolve();
    s.createBlankDesign('Second Save');
    const second = s.persistNow();
    releaseFirst();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(savedPayloads).toHaveLength(2);
    expect(savedPayloads[0].state.revision).toBe(1);
    // The second save is built after the first accepted revision 2, never stale.
    expect(savedPayloads[1].state.revision).toBe(2);
    expect(savedPayloads[1].state.designs.some((d) => d.name === 'Second Save')).toBe(true);
    expect(s.state.revision).toBe(3);
  });

  it('restoreBackup reports failure when the save is rejected by a newer revision', async () => {
    const baseDesign = { id: 'design-base', name: 'Base', origin: 'user', elements: [] };
    const remoteDesign = { id: 'design-remote', name: 'Remote Edit', origin: 'user', elements: [] };
    const backupDesign = { id: 'design-backup', name: 'Backup Design', origin: 'user', elements: [] };
    desktopAdapter.load = async () => state([baseDesign], 1);
    desktopAdapter.save = async () => ({ saved: false, revision: 2 });
    desktopAdapter.listBackups = async () => [];
    desktopAdapter.createBackup = async () => ({ id: 'bk-1', createdAt: new Date().toISOString(), reason: 'pre-restore', designs: 1, size: 10 });
    desktopAdapter.readBackup = async () => state([backupDesign], 0);
    const s = new AppStore();
    await s.init();
    desktopAdapter.load = async () => state([baseDesign, remoteDesign], 2);
    const ok = await s.restoreBackup('bk-1');
    expect(ok).toBe(false);
    expect(s.state.designs.some((d) => d.name === 'Backup Design')).toBe(false);
    expect(s.state.designs.some((d) => d.name === 'Remote Edit')).toBe(true);
  });

  it('forces a recovered older backup over the newer database revision', async () => {
    const backupDesign = { id: 'design-backup', name: 'Backup Design', origin: 'user', elements: [] };
    let savedForce: boolean | undefined;
    desktopAdapter.load = async () => {
      throw new Error('unreadable database state');
    };
    desktopAdapter.save = async (_payload, opts) => {
      savedForce = opts?.force;
      return { saved: true, revision: 7 };
    };
    desktopAdapter.listBackups = async () => [{ id: 'bk-1', createdAt: new Date().toISOString(), reason: 'manual', designs: 1, size: 10 }];
    desktopAdapter.readBackup = async () => state([backupDesign], 0);
    desktopAdapter.createBackup = async () => ({ id: 'bk-2', createdAt: new Date().toISOString(), reason: 'pre-restore', designs: 1, size: 10 });
    const s = new AppStore();
    await s.init();
    expect(s.state.recoveredFromBackup).toBe(true);
    expect(savedForce).toBe(true);
    expect(s.state.revision).toBe(7);
    expect(s.state.designs.some((d) => d.name === 'Backup Design')).toBe(true);
  });
});
