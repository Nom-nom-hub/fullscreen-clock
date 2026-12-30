import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AppStore } from '../src/store/appStore';
import { stateFromPersisted } from '../src/store/stateHydration';
import { BACKUPS_MIGRATION, DISPLAYS_MIGRATION, PLAYLISTS_MIGRATION, STATE_SCHEMA_VERSION } from '../src/services/playlist';
import { webAdapter } from '../src/storage/state';
import { defaultTimerSnapshot, maxBackupTotalBytes, pruneBackups, sanitizeTimerSnapshot } from '../src/services/backups';
import {
  backupFileName,
  countBackupPayload,
  describeBackupCounts,
  exportFullBackup,
  formatByteSize,
  inspectFullBackup,
} from '../src/schema/backup';
import { buildFullBackup, previewFullBackup } from '../src/services/fullBackup';
import { utilities } from '../src/services/timers';
import { checksumForEnvelope } from '../src/schema/share';
import type { BackupMeta, TimerSnapshot } from '../src/schema/types';
import type { MonitorLike } from '../src/services/monitors';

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

/** Rebuild the checksum after editing an envelope for a test. */
function reseal(obj: Record<string, unknown>): string {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (k !== 'checksum') rest[k] = v;
  const checksum = checksumForEnvelope(rest);
  return JSON.stringify({ ...rest, checksum }, null, 2);
}

const PRIMARY: MonitorLike = { id: 0, name: 'Primary', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0 };

beforeEach(() => {
  mem.clear();
  utilities.restoreSnapshot(defaultTimerSnapshot());
});

describe('1.13 full backup file', () => {
  it('carries designs, collections, playlists, displays, settings, alarms and timers with name, versions and checksum', async () => {
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    const col = s.createCollection('Favourites');
    s.addToCollection(col.id, mine.id);
    const pl = s.createPlaylist('Evening');
    s.addDesignToPlaylist(pl.id, mine.id);
    s.addAlarm({ time: '07:30', label: 'Wake' });
    const key = 'Dell_U2723QE-3840x2160@-3840,0';
    s.assignMonitorTarget(key, `design:${mine.id}`);
    s.updateSettings({
      theme: 'light',
      monitors: {
        ...s.state.settings.monitors,
        knownDisplays: [{ key, name: 'Dell U2723QE', width: 3840, height: 2160, x: -3840, y: 0, scaleFactor: 1, lastSeenAt: '2026-12-20T00:00:00.000Z' }],
      },
    });
    const timers: TimerSnapshot = {
      stopwatch: { elapsed: 12_345, laps: [{ index: 1, total: 12_345, split: 12_345 }] },
      countdown: { durationMs: 90_000 },
      pomodoro: { workMin: 30, shortMin: 7, longMin: 20, intervals: 3, completed: 2 },
    };
    utilities.restoreSnapshot(timers);

    const built = buildFullBackup(s.state, new Date('2026-12-23T10:00:00.000Z'));
    const parsed = JSON.parse(built.text);

    expect(parsed.app).toBe('fullscreen-clock');
    expect(parsed.format).toBe('fsc');
    expect(parsed.formatVersion).toBe(1);
    expect(parsed.kind).toBe('backup');
    expect(parsed.name).toBe('Fullscreen Clock backup 2026-12-23');
    expect(parsed.appVersion).toBe('1.14.1');
    expect(parsed.schemaVersion).toBe(4);
    expect(parsed.exportedAt).toBe('2026-12-23T10:00:00.000Z');
    expect(parsed.checksum).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(parsed.state.designs.map((d: { name: string }) => d.name)).toEqual(['Mine']);
    expect(parsed.state.designs.some((d: { origin: string }) => d.origin === 'builtin')).toBe(false);
    expect(parsed.state.playlists[0].name).toBe('Evening');
    expect(parsed.state.collections[0].name).toBe('Favourites');
    expect(parsed.state.alarms[0]).toMatchObject({ time: '07:30', label: 'Wake' });
    expect(parsed.state.settings.theme).toBe('light');
    expect(parsed.state.settings.monitors.assignments[key]).toBe(mine.id);
    expect(parsed.state.settings.monitors.knownDisplays[0].key).toBe(key);
    expect(parsed.state.timers).toEqual(timers);

    expect(built.fileName).toBe('fullscreen-clock-backup-2026-12-23.fscbackup');
    expect(built.fileName).toBe(backupFileName(new Date('2026-12-23T10:00:00.000Z')));
    expect(built.bytes).toBeGreaterThan(0);
    expect(built.sizeLabel).toBe(formatByteSize(built.bytes));
    expect(built.summary).toEqual(expect.arrayContaining(['1 design', '1 playlist', '1 collection', '1 alarm', '1 saved display']));
    expect(describeBackupCounts(countBackupPayload(parsed.state))).toContain('1 saved display');
  });

  it('previews what a backup holds, how many designs are new and that nothing changed', async () => {
    const s = await fresh();
    const a = s.createBlankDesign('Alpha')!;
    const b = s.createBlankDesign('Beta')!;
    const built = buildFullBackup(s.state);
    const before = JSON.stringify(s.state);

    const preview = previewFullBackup(built.text, s.state.designs);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.checksumValid).toBe(true);
    expect(preview.canRestore).toBe(true);
    expect(preview.warnings).toEqual([]);
    expect(preview.counts.designs).toBe(2);
    expect(preview.counts.newDesigns).toBe(0);
    expect(preview.counts.existingDesigns).toBe(2);
    expect(preview.exportedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // Against a library with only one of the two designs, the other is new.
    const partial = inspectFullBackup(built.text, { existingDesignIds: [a.id], existingDesignNames: [a.name] });
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.counts.newDesigns).toBe(1);
      expect(partial.counts.existingDesigns).toBe(1);
    }
    expect(b.id).toBeTruthy();
    expect(JSON.stringify(s.state)).toBe(before);
  });
});

describe('1.13 checksum, newer schema and corrupt files', () => {
  it('flags a changed file and a missing checksum in plain words and blocks restore', async () => {
    const s = await fresh();
    s.createBlankDesign('Mine');
    const built = buildFullBackup(s.state);
    const obj = JSON.parse(built.text);
    obj.state.alarms.push({ id: 'alarm-x', label: 'Changed', time: '08:00', days: [], enabled: true, sound: 'chime', createdAt: '2026-12-23T00:00:00.000Z' });
    const tampered = JSON.stringify(obj, null, 2);
    const bad = inspectFullBackup(tampered);
    expect(bad.ok).toBe(true);
    if (bad.ok) {
      expect(bad.checksumValid).toBe(false);
      expect(bad.canRestore).toBe(false);
      expect(bad.payload).toBeNull();
      expect(bad.warnings.join(' ')).toMatch(/changed after it was made \(checksum does not match\)/i);
    }

    delete obj.checksum;
    const missing = inspectFullBackup(JSON.stringify(obj));
    expect(missing.ok).toBe(true);
    if (missing.ok) {
      expect(missing.checksumPresent).toBe(false);
      expect(missing.checksumValid).toBe(false);
      expect(missing.canRestore).toBe(false);
      expect(missing.warnings.join(' ')).toMatch(/checksum is missing/i);
    }

    const before = JSON.stringify(s.state);
    const outcome = await s.restoreFullBackup(tampered, 'replace', { silent: true });
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toMatch(/checksum does not match/i);
    expect(JSON.stringify(s.state)).toBe(before);
  });

  it('refuses a newer-schema backup with a plain warning even when the checksum is valid', async () => {
    const s = await fresh();
    const keep = s.createBlankDesign('Current')!;
    s.updateSettings({ theme: 'light' });
    const built = buildFullBackup(s.state);
    const obj = JSON.parse(built.text);
    obj.schemaVersion = STATE_SCHEMA_VERSION + 1;
    const future = reseal(obj);

    const preview = inspectFullBackup(future);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.checksumValid).toBe(true);
    expect(preview.newerSchema).toBe(true);
    expect(preview.canRestore).toBe(false);
    expect(preview.warnings.join(' ')).toMatch(/newer version of Fullscreen Clock/);
    expect(preview.warnings.join(' ')).toMatch(/schema version 5/);
    expect(preview.warnings.join(' ')).toMatch(/Update the app/);

    const before = JSON.stringify(s.state);
    const outcome = await s.restoreFullBackup(future, 'replace', { silent: true });
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toMatch(/newer version/i);
    expect(JSON.stringify(s.state)).toBe(before);
    expect(s.getDesign(keep.id)).toBeTruthy();
  });

  it('reports corrupt and foreign files in plain words', () => {
    const empty = inspectFullBackup('   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toMatch(/empty/i);

    const broken = inspectFullBackup('{broken json');
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.error).toMatch(/not valid JSON/i);

    const foreign = inspectFullBackup(JSON.stringify({ app: 'another-app', kind: 'backup' }));
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(foreign.error).toMatch(/not a Fullscreen Clock backup/i);

    const design = inspectFullBackup(JSON.stringify({ app: 'fullscreen-clock', kind: 'design' }));
    expect(design.ok).toBe(false);
    if (!design.ok) expect(design.error).toMatch(/not a full backup/i);

    const noState = inspectFullBackup(JSON.stringify({ app: 'fullscreen-clock', format: 'fsc', formatVersion: 1, kind: 'backup', name: 'B', appVersion: '1.13.0', schemaVersion: 4, exportedAt: '2026-12-23T00:00:00.000Z' }));
    expect(noState.ok).toBe(false);
    if (!noState.ok) expect(noState.error).toMatch(/does not contain a saved setup/i);
  });

  it('reports a damaged designs list inside an otherwise valid envelope', async () => {
    const s = await fresh();
    s.createBlankDesign('Mine');
    const obj = JSON.parse(buildFullBackup(s.state).text);
    obj.state.designs = 'not an array';
    const res = inspectFullBackup(reseal(obj));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/designs list is missing or not valid/i);
  });
});

describe('1.13 restore: replace, merge and self-repair', () => {
  it('round-trips a full backup with replace and leaves a safety copy first', async () => {
    const s1 = await fresh();
    const mine = s1.createBlankDesign('Mine')!;
    const col = s1.createCollection('Favourites');
    s1.addToCollection(col.id, mine.id);
    const pl = s1.createPlaylist('Evening');
    s1.addDesignToPlaylist(pl.id, mine.id);
    s1.addAlarm({ time: '07:30', label: 'Wake' });
    const key = 'Dell_U2723QE-3840x2160@-3840,0';
    s1.assignMonitorTarget(key, `design:${mine.id}`);
    s1.updateSettings({ theme: 'light', defaultDesignId: mine.id });
    utilities.restoreSnapshot({
      stopwatch: { elapsed: 12_345, laps: [{ index: 1, total: 12_345, split: 12_345 }] },
      countdown: { durationMs: 90_000 },
      pomodoro: { workMin: 30, shortMin: 7, longMin: 20, intervals: 3, completed: 2 },
    });
    const built = buildFullBackup(s1.state);

    const s2 = await fresh();
    s2.createBlankDesign('Other');
    utilities.restoreSnapshot(defaultTimerSnapshot());
    const preview = previewFullBackup(built.text, s2.state.designs);
    expect(preview.ok).toBe(true);
    if (preview.ok) expect(preview.counts.newDesigns).toBe(1);

    const outcome = await s2.restoreFullBackup(built.text, 'replace', { silent: true });
    expect(outcome.ok).toBe(true);
    expect(outcome.mode).toBe('replace');
    expect(outcome.note).toBe('Restored 1 design, 1 playlist, 1 collection and 1 alarm.');
    expect(outcome.repairNote).toBeNull();

    expect(s2.state.designs.some((d) => d.name === 'Mine')).toBe(true);
    expect(s2.state.designs.some((d) => d.name === 'Other')).toBe(false);
    expect(s2.state.designs.filter((d) => d.origin === 'builtin')).toHaveLength(12);
    expect(s2.state.playlists).toHaveLength(1);
    expect(s2.state.collections).toHaveLength(1);
    expect(s2.state.alarms).toHaveLength(1);
    expect(s2.state.settings.theme).toBe('light');
    expect(s2.state.settings.defaultDesignId).toBe(mine.id);
    expect(s2.state.settings.monitors.assignments[key]).toBe(mine.id);
    expect(s2.state.schemaVersion).toBe(4);
    expect(s2.state.migrations).toContain(BACKUPS_MIGRATION);
    expect(utilities.snapshot()).toEqual({
      stopwatch: { elapsed: 12_345, laps: [{ index: 1, total: 12_345, split: 12_345 }] },
      countdown: { durationMs: 90_000 },
      pomodoro: { workMin: 30, shortMin: 7, longMin: 20, intervals: 3, completed: 2 },
    });
    const backups = await s2.listBackups();
    expect(backups.some((b) => b.reason === 'pre-restore')).toBe(true);
    const written = JSON.parse(mem.get('fsc.state.v1')!);
    expect(written.schemaVersion).toBe(4);
    expect(written.timers.countdown.durationMs).toBe(90_000);
    expect(written.migrations).toContain(BACKUPS_MIGRATION);
  });

  it('merge adds missing designs and keeps current settings, alarms, collections and playlists', async () => {
    const s = await fresh();
    const current = s.createBlankDesign('Current')!;
    const extra = s.createBlankDesign('Extra')!;
    const pl = s.createPlaylist('Backup playlist');
    s.addDesignToPlaylist(pl.id, current.id);
    const built = buildFullBackup(s.state);
    const obj = JSON.parse(built.text);
    // Keep the backup valid with its playlist. Current setup changes and loses Extra.
    obj.state.playlists = [{ ...s.state.playlists[0], name: 'Backup playlist' }];
    obj.state.settings.monitors.assignments = { 'Dell-1920x1080@1920,0': extra.id };
    obj.state.collections.push({ id: 'col-backup', name: 'Backup collection', designIds: [current.id], createdAt: '2026-12-20T00:00:00.000Z' });
    const text = reseal(obj);

    expect(s.deleteDesign(extra.id)).toBe(true);
    s.renamePlaylist(pl.id, 'Current playlist');
    s.saveDesign({ ...current, name: 'Current Edited' });
    s.updateSettings({ theme: 'light' });
    s.addAlarm({ time: '06:00', label: 'Early' });
    s.assignMonitorTarget('Primary-1920x1080@0,0', `design:${current.id}`);

    const outcome = await s.restoreFullBackup(text, 'merge', { silent: true });
    expect(outcome.ok).toBe(true);
    expect(outcome.mode).toBe('merge');
    expect(outcome.addedDesigns).toBe(1);
    expect(outcome.note).toMatch(/^Added 1 missing design\. Your current settings stayed as they were\./);

    const names = s.state.designs.map((d) => d.name).sort();
    expect(names).toContain('Current Edited');
    expect(names).not.toContain('Current');
    expect(names).toContain('Extra');
    expect(s.state.designs.filter((d) => d.name === 'Extra')).toHaveLength(1);
    expect(s.state.settings.theme).toBe('light');
    expect(s.state.alarms.map((a) => a.label)).toEqual(['Early']);
    expect(s.state.collections).toHaveLength(0);
    expect(s.state.playlists.map((p) => p.name)).toEqual(['Current playlist']);
    expect(s.state.settings.monitors.assignments).toEqual({ 'Primary-1920x1080@0,0': current.id });
  });

  it('drops missing designs, playlists and displays with a one-line note and the 1.12 fallback', async () => {
    const s = await fresh();
    const valid = s.createBlankDesign('Valid')!;
    const pl = s.createPlaylist('Good');
    s.addDesignToPlaylist(pl.id, valid.id);
    const built = buildFullBackup(s.state);
    const obj = JSON.parse(built.text);
    const st = obj.state;
    const nowIso = '2026-12-20T00:00:00.000Z';
    st.playlists[0].designIds.push('design-missing');
    st.playlists.push({
      schemaVersion: 1,
      id: 'pl-empty',
      name: 'Broken playlist',
      designIds: ['design-missing'],
      shape: 'rotate',
      rotateMinutes: 10,
      dayWindows: [{ designId: 'design-missing', start: '09:00', end: '10:00' }],
      resumeDesignId: null,
      resumeAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    st.collections.push({ id: 'col-1', name: 'Mixed', designIds: [valid.id, 'design-missing'], createdAt: nowIso });
    st.favorites = [valid.id, 'design-missing'];
    st.settings.defaultDesignId = 'design-missing';
    st.settings.monitors.assignments = { 'Gone-1920x1080@1920,0': valid.id, 'missing-key': 'design-missing' };
    st.settings.monitors.playlists = { 'Gone-1920x1080@1920,0': pl.id, 'other-display': 'pl-empty' };
    st.settings.monitors.dayNight = { primary: { enabled: true, dayDesignId: 'design-missing', nightDesignId: valid.id, dayStart: '07:00', nightStart: '19:00' } };
    st.settings.monitors.parked = { 'Gone-1920x1080@1920,0': 'design:design-missing' };
    st.settings.monitors.knownDisplays = [{ key: 'Gone-1920x1080@1920,0', name: 'Gone', width: 1920, height: 1080, x: 1920, y: 0, scaleFactor: 1, lastSeenAt: nowIso }];
    st.settings.windows.saved = [
      { id: 'w1', designId: 'design-missing', monitorKey: null, alwaysOnTop: false, clockTheme: 'auto' },
      { id: 'w2', designId: valid.id, monitorKey: null, alwaysOnTop: false, clockTheme: 'auto' },
    ];
    const text = reseal(obj);

    const target = await fresh();
    const outcome = await target.restoreFullBackup(text, 'replace', { silent: true, monitors: [PRIMARY] });
    expect(outcome.ok).toBe(true);
    expect(outcome.repairNote).toMatch(/^Removed \d+ missing design links and 1 empty playlist\.$/);
    expect(outcome.note).toContain('Restored 1 design');

    // Playlist keeps its valid design and loses the missing one; the empty playlist is dropped.
    expect(target.state.playlists.map((p) => p.name)).toEqual(['Good']);
    expect(target.state.playlists[0].designIds).toEqual([valid.id]);
    expect(target.state.collections[0].designIds).toEqual([valid.id]);
    expect(target.state.favorites).toEqual([valid.id]);
    expect(target.state.settings.windows.saved.map((w) => w.id)).toEqual(['w2']);
    expect(target.state.settings.defaultDesignId).not.toBe('design-missing');
    expect(target.state.designs.some((d) => d.id === target.state.settings.defaultDesignId)).toBe(true);

    // Missing display setup is parked; the primary gets the safe default and a one-line notice.
    const primaryKey = 'Primary-1920x1080@0,0';
    expect(target.state.settings.monitors.parked?.['Gone-1920x1080@1920,0']).toBe(`playlist:${pl.id}`);
    expect(target.state.settings.monitors.assignments[primaryKey]).toBe(target.state.settings.defaultDesignId);
    expect(target.state.settings.monitors.fallbackNotice?.message).toMatch(/A saved display is not connected\. Showing/);
    expect(target.state.settings.monitors.fallbackNotice?.message).toContain('Primary');
    expect(target.state.settings.monitors.dayNight[primaryKey]).toMatchObject({ dayDesignId: null, nightDesignId: valid.id });
    expect(target.state.settings.monitors.overrides).toEqual({});
    expect(target.state.settings.monitors.assignments['missing-key']).toBeUndefined();
  });

  it('drops parked targets and overrides that point at missing designs', async () => {
    const s = await fresh();
    const valid = s.createBlankDesign('Valid')!;
    const parsed = stateFromPersisted({
      version: 1,
      designs: [valid],
      settings: {
        defaultDesignId: valid.id,
        monitors: {
          assignments: {},
          playlists: {},
          overrides: {},
          dayNight: {},
          parked: { 'Old-1024x768@0,0': 'design:gone' },
          knownDisplays: [],
        },
      },
      alarms: [],
      collections: [],
      favorites: [],
      playlists: [],
    } as never, [{ ...valid, id: 'builtin-1', origin: 'builtin', name: 'Preset' } as never]);
    const { repairRestoredState } = await import('../src/services/backupRepair');
    const repaired = repairRestoredState(parsed, null);
    expect(repaired.state.settings.monitors.parked).toEqual({});
    expect(repaired.note).toMatch(/^Removed 1 missing design link\.$/);
  });
});

describe('1.13 automatic safety copies and schema v4', () => {
  it('prunes old copies by count and total size, always keeping the newest', () => {
    const items = [5, 4, 3, 2, 1].map((n) => ({ meta: { id: `b${n}`, size: 10 } as BackupMeta }));
    expect(pruneBackups(items, 3, 1000).map((i) => i.meta.id)).toEqual(['b5', 'b4', 'b3']);
    expect(pruneBackups(items, 5, 25).map((i) => i.meta.id)).toEqual(['b5', 'b4']);
    expect(pruneBackups(items, 5, 5).map((i) => i.meta.id)).toEqual(['b5']);
    expect(pruneBackups(items, 1, 1000).map((i) => i.meta.id)).toEqual(['b5']);
    expect(maxBackupTotalBytes(0)).toBe(1024 * 1024);
    expect(maxBackupTotalBytes(9000)).toBe(500 * 1024 * 1024);
    expect(maxBackupTotalBytes(undefined)).toBe(50 * 1024 * 1024);
  });

  it('caps the browser safety copies by total size and keeps the newest', async () => {
    const make = (name: string) => ({
      version: 1 as const,
      designs: [{ id: 'design-1', name } as never],
      settings: {} as never,
      alarms: [],
      collections: [],
      favorites: [],
      timers: defaultTimerSnapshot(),
    });
    const first = await webAdapter.createBackup(make('One'), 'auto', 50, 10 * 1024 * 1024);
    expect(first).not.toBeNull();
    const cap = Math.max(1, first!.size) * 3;
    await new Promise((r) => setTimeout(r, 3));
    const second = await webAdapter.createBackup(make('Two'), 'auto', 50, cap);
    await new Promise((r) => setTimeout(r, 3));
    const third = await webAdapter.createBackup(make('Three'), 'auto', 50, cap);
    const list = await webAdapter.listBackups();
    expect(list).toHaveLength(2);
    expect(list[0].id).toBe(third!.id);
    expect(list[1].id).toBe(second!.id);
    expect(list.reduce((sum, b) => sum + b.size, 0)).toBeLessThanOrEqual(cap);
    // A tiny cap still keeps the newest copy.
    await new Promise((r) => setTimeout(r, 3));
    const fourth = await webAdapter.createBackup(make('Four'), 'auto', 50, 1);
    const tiny = await webAdapter.listBackups();
    expect(tiny).toHaveLength(1);
    expect(tiny[0].id).toBe(fourth!.id);
  });

  it('migrates a v3 save to schema v4 and clamps the new size cap', async () => {
    const v3 = {
      version: 1,
      schemaVersion: 3,
      designs: [],
      settings: {
        theme: 'light',
        backups: { auto: true, intervalMinutes: 20, keep: 8 },
        monitors: { assignments: {}, playlists: {}, overrides: {}, dayNight: {}, parked: {}, knownDisplays: [] },
      },
      alarms: [],
      collections: [],
      favorites: [],
      playlists: [],
      migrations: [PLAYLISTS_MIGRATION, DISPLAYS_MIGRATION],
    };
    const migrated = stateFromPersisted(v3 as never, []);
    expect(STATE_SCHEMA_VERSION).toBe(4);
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.migrations).toContain(BACKUPS_MIGRATION);
    expect(migrated.settings.backups.maxTotalMB).toBe(50);
    expect(migrated.settings.backups.keep).toBe(8);
    expect(migrated.settings.backups.intervalMinutes).toBe(20);
    expect(migrated.timers).toEqual(defaultTimerSnapshot());

    const capped = stateFromPersisted({
      ...v3,
      settings: { ...v3.settings, backups: { auto: false, intervalMinutes: 0, keep: 999, maxTotalMB: 9000 } },
    } as never, []);
    expect(capped.settings.backups).toEqual({ auto: false, intervalMinutes: 1, keep: 50, maxTotalMB: 500 });

    mem.set('fsc.state.v1', JSON.stringify(v3));
    const s = await fresh();
    expect(s.state.schemaVersion).toBe(4);
    expect(s.state.migrations).toContain(BACKUPS_MIGRATION);
    await s.persistNow();
    const saved = JSON.parse(mem.get('fsc.state.v1')!);
    expect(saved.schemaVersion).toBe(4);
    expect(saved.settings.backups.maxTotalMB).toBe(50);
    expect(saved.migrations).toContain(BACKUPS_MIGRATION);
    expect(saved.timers).toEqual(defaultTimerSnapshot());
  });

  it('sanitises timer snapshots and restores them from a safety copy', async () => {
    expect(sanitizeTimerSnapshot({ countdown: { durationMs: 1 }, pomodoro: { workMin: 999, intervals: 0 } })).toEqual({
      stopwatch: { elapsed: 0, laps: [] },
      countdown: { durationMs: 1000 },
      pomodoro: { workMin: 90, shortMin: 5, longMin: 15, intervals: 2, completed: 0 },
    });
    const s = await fresh();
    const mine = s.createBlankDesign('Mine')!;
    utilities.restoreSnapshot({ stopwatch: { elapsed: 5000, laps: [] }, countdown: { durationMs: 60_000 }, pomodoro: { workMin: 25, shortMin: 5, longMin: 15, intervals: 4, completed: 1 } });
    const meta = await s.createBackup('manual', { silent: true });
    utilities.restoreSnapshot(defaultTimerSnapshot());
    s.deleteDesign(mine.id);
    const ok = await s.restoreBackup(meta!.id, { silent: true });
    expect(ok).toBe(true);
    expect(s.state.designs.some((d) => d.id === mine.id)).toBe(true);
    expect(utilities.snapshot().countdown.durationMs).toBe(60_000);
    expect(utilities.snapshot().stopwatch.elapsed).toBe(5000);
  });
});

describe('1.13 source wiring and docs', () => {
  const read = (p: string) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

  it('ships the full backup panel, restore preview, confirmation and Rust size cap', () => {
    const settings = read('src/settings/Settings.tsx');
    const modal = read('src/components/BackupRestoreModal.tsx');
    const backup = read('src/schema/backup.ts');
    const rust = read('src-tauri/src/commands/backups.rs');
    expect(settings).toContain('Full backup');
    expect(settings).toContain('backup-summary');
    expect(settings).toContain('backup-drop');
    expect(settings).toContain('BackupRestoreModal');
    expect(settings).toContain('Automatic safety copies');
    expect(settings).toContain('local storage');
    expect(modal).toContain('Checksum verified');
    expect(modal).toContain('Replace everything');
    expect(modal).toContain('Merge backup');
    expect(backup).toContain('checksum does not match');
    expect(backup).toContain('newer version of Fullscreen Clock');
    expect(rust).toContain('max_total_bytes');
    expect(read('docs/BACKUPS.md')).toContain('fscbackup');
    expect(read('docs/WINDOWS.md')).toContain('1.14.1');
    expect(read('docs/UPDATES.md')).toContain('1.14.1');
    expect(read('.landing/index.html')).toContain('New in 1.14.1');
    expect(read('.landing/index.html')).toContain('New in 1.14.0');
  });
});
