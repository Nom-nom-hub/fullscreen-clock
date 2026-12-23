import { beforeEach, describe, expect, it } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { BUILTIN_PRESETS } from '../src/presets';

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

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

beforeEach(() => {
  mem.clear();
});

describe('design version history', () => {
  it('records the previous content when a design changes', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    s.saveDesign({ ...clone(mine), name: 'Mine v2' }, { silent: true });
    const versions = s.listVersions(mine.id);
    expect(versions).toHaveLength(1);
    expect(versions[0].reason).toBe('save');
    expect(versions[0].designId).toBe(mine.id);
    expect(versions[0].design.name).toBe('Mine');
    expect(versions[0].design.elements).toEqual(mine.elements);
  });

  it('does not record a version when the saved content is unchanged', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    s.saveDesign(clone(mine), { silent: true });
    s.saveDesign(clone(mine), { silent: true });
    expect(s.listVersions(mine.id)).toHaveLength(0);
  });

  it('can be turned off for automatic versions', async () => {
    const s = await fresh();
    s.updateSettings({ history: { enabled: false, maxPerDesign: 20 } });
    const mine = s.createBlankDesign('Mine')!;
    s.saveDesign({ ...clone(mine), name: 'Mine v2' }, { silent: true });
    expect(s.listVersions(mine.id)).toHaveLength(0);
    // manual snapshots still work with automatic history off
    const snap = s.snapshotDesign(mine.id, 'Milestone');
    expect(snap).not.toBeNull();
    expect(s.listVersions(mine.id)).toHaveLength(1);
    expect(s.listVersions(mine.id)[0].label).toBe('Milestone');
  });

  it('caps versions per design and keeps the newest first', async () => {
    const s = await fresh();
    s.updateSettings({ history: { enabled: true, maxPerDesign: 3 } });
    const mine = s.createBlankDesign('D0')!;
    let current = mine;
    for (let i = 1; i <= 5; i++) {
      current = s.saveDesign({ ...clone(current), name: `D${i}` }, { silent: true })!;
    }
    const versions = s.listVersions(mine.id);
    expect(versions).toHaveLength(3);
    expect(versions.map((v) => v.design.name)).toEqual(['D4', 'D3', 'D2']);
  });

  it('restores a version of a user design in place and records the current content first', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    const el = clone(BUILTIN_PRESETS[0].elements[0]);
    const snap = s.snapshotDraft({ ...clone(mine), elements: [el] }, 'With clock')!;
    expect(snap.designId).toBe(mine.id);
    s.saveDesign({ ...clone(mine), name: 'Mine', elements: [] }, { silent: true });

    const restored = s.restoreVersion(snap.id)!;
    expect(restored.id).toBe(mine.id);
    expect(restored.name).toBe('Mine');
    expect(restored.elements).toHaveLength(1);
    expect(s.getDesign(mine.id)!.elements).toHaveLength(1);
    const versions = s.listVersions(mine.id);
    expect(versions[0].reason).toBe('before-restore');
    expect(versions[0].design.elements).toHaveLength(0);
  });

  it('restoring a snapshot of a built-in creates a new user design and leaves the preset intact', async () => {
    const s = await fresh();
    const preset = s.getDesign('preset-minimal')!;
    const before = JSON.stringify(preset);
    const snap = s.snapshotDraft({ ...clone(preset), name: 'My Minimal' }, 'Draft')!;
    const restored = s.restoreVersion(snap.id)!;
    expect(restored.id).not.toBe('preset-minimal');
    expect(restored.origin).toBe('user');
    expect(restored.name).toBe('My Minimal Restored');
    expect(restored.elements).toEqual(preset.elements);
    expect(JSON.stringify(s.getDesign('preset-minimal'))).toBe(before);
    expect(s.state.designs).toHaveLength(13);
  });

  it('restoring a version of a deleted design creates a new user design', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Gone')!;
    const snap = s.snapshotDesign(mine.id)!;
    expect(s.deleteDesign(mine.id)).toBe(true);
    const restored = s.restoreVersion(snap.id)!;
    expect(restored.id).not.toBe(mine.id);
    expect(restored.origin).toBe('user');
    expect(restored.name).toBe('Gone Restored');
    expect(s.state.designs.some((d) => d.id === restored.id)).toBe(true);
  });

  it('deletes one version or all versions of a design', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    const a = s.snapshotDesign(mine.id, 'A')!;
    const b = s.snapshotDesign(mine.id, 'B')!;
    expect(s.listVersions(mine.id)).toHaveLength(2);
    s.deleteVersion(a.id);
    expect(s.listVersions(mine.id).map((v) => v.id)).toEqual([b.id]);
    s.clearVersions(mine.id);
    expect(s.listVersions(mine.id)).toHaveLength(0);
    expect(s.restoreVersion('missing')).toBeNull();
  });

  it('persists history and lastBackupAt across a reload', async () => {
    const s1 = await fresh();
    const mine = s1.createBlankDesign('Mine')!;
    s1.saveDesign({ ...clone(mine), name: 'Mine v2' }, { silent: true });
    await s1.createBackup('manual');
    await s1.persistNow();
    const savedAt = s1.state.lastBackupAt;

    const s2 = await fresh();
    expect(s2.listVersions(mine.id)).toHaveLength(1);
    expect(s2.listVersions(mine.id)[0].design.name).toBe('Mine');
    expect(s2.state.lastBackupAt).toBe(savedAt);
  });
});
