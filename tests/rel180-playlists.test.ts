import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { BUILTIN_PRESETS } from '../src/presets';
import { defaultSettings } from '../src/schema/defaults';
import type { DesignPlaylist } from '../src/schema/types';
import {
  PLAYLISTS_MIGRATION,
  PlaylistTimer,
  STATE_SCHEMA_VERSION,
  nextDayBoundary,
  sanitizePlaylist,
  selectPlaylistDesign,
} from '../src/services/playlist';
import { effectiveDesignForMonitor } from '../src/services/dayNight';
import { applyScheduleToScreensaverTargets, screensaverMonitorTargets } from '../src/services/screensaver';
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

beforeEach(() => mem.clear());
afterEach(() => vi.useRealTimers());

function playlist(patch: Partial<DesignPlaylist> = {}): DesignPlaylist {
  return {
    schemaVersion: 1,
    id: 'pl-1',
    name: 'Morning',
    shape: 'rotate',
    designIds: ['a', 'b', 'c'],
    rotateMinutes: 5,
    dayWindows: [],
    resumeDesignId: null,
    resumeAt: null,
    createdAt: new Date(2026, 11, 23, 8, 0, 0, 0).toISOString(),
    updatedAt: new Date(2026, 11, 23, 8, 0, 0, 0).toISOString(),
    ...patch,
  };
}

const monitor: MonitorLike = { id: 0, name: 'Main', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0, key: 'main' };
const at = (h: number, m: number, s = 0) => new Date(2026, 11, 23, h, m, s, 0).getTime();

describe('1.8.0 playlists: rotation timing under a fixed clock', () => {
  it('rotates every N minutes in order and reports the next change time', () => {
    const p = playlist();
    const t0 = at(8, 0);
    const first = selectPlaylistDesign(p, t0, () => true)!;
    expect(first.designId).toBe('a');
    expect(first.nextDesignId).toBe('b');
    expect(first.nextChangeAt).toBe(t0 + 5 * 60_000);
    expect(selectPlaylistDesign(p, t0 + 5 * 60_000 - 1, () => true)!.designId).toBe('a');
    expect(selectPlaylistDesign(p, t0 + 5 * 60_000, () => true)!.designId).toBe('b');
    expect(selectPlaylistDesign(p, t0 + 10 * 60_000, () => true)!.designId).toBe('c');
    expect(selectPlaylistDesign(p, t0 + 15 * 60_000, () => true)!.designId).toBe('a');
  });

  it('resumes from the saved position and keeps the remaining slot time', () => {
    const t0 = at(8, 0);
    const p = playlist({ resumeDesignId: 'b', resumeAt: t0 });
    const hit = selectPlaylistDesign(p, t0 + 60_000, () => true)!;
    expect(hit.designId).toBe('b');
    expect(hit.nextDesignId).toBe('c');
    expect(hit.nextChangeAt).toBe(t0 + 5 * 60_000);
    expect(hit.since).toBe(t0);
  });

  it('treats a one-design playlist like a fixed design with no next change', () => {
    const p = playlist({ designIds: ['a'] });
    const hit = selectPlaylistDesign(p, at(8, 0), () => true)!;
    expect(hit.designId).toBe('a');
    expect(hit.nextDesignId).toBeNull();
    expect(hit.nextChangeAt).toBeNull();
  });
});

describe('1.8.0 playlists: day-window selection at boundaries', () => {
  const day = playlist({
    shape: 'day',
    designIds: ['day', 'night'],
    dayWindows: [
      { designId: 'day', start: '00:00', end: '12:00' },
      { designId: 'night', start: '12:00', end: '00:00' },
    ],
  });

  it('uses start inclusive and end exclusive at each window boundary', () => {
    expect(selectPlaylistDesign(day, at(0, 0), () => true)!.designId).toBe('day');
    expect(selectPlaylistDesign(day, at(5, 59), () => true)!.designId).toBe('day');
    expect(selectPlaylistDesign(day, at(11, 59), () => true)!.designId).toBe('day');
    expect(selectPlaylistDesign(day, at(12, 0), () => true)!.designId).toBe('night');
    expect(selectPlaylistDesign(day, at(23, 59), () => true)!.designId).toBe('night');
    // A gap between windows falls back to the first design in the playlist.
    const gapped = playlist({ ...day, dayWindows: [{ designId: 'day', start: '06:00', end: '12:00' }, { designId: 'night', start: '12:00', end: '00:00' }] });
    expect(selectPlaylistDesign(gapped, at(3, 0), () => true)!.designId).toBe('day');
  });

  it('finds the next day boundary strictly after now', () => {
    const now = at(11, 59, 30);
    const next = nextDayBoundary(day.dayWindows, now)!;
    expect(next).toBe(at(12, 0));
    expect(selectPlaylistDesign(day, now, () => true)!.designId).toBe('day');
    expect(selectPlaylistDesign(day, next, () => true)!.designId).toBe('night');
  });

  it('handles a window that wraps past midnight', () => {
    const wrap = playlist({
      shape: 'day',
      designIds: ['night', 'day'],
      dayWindows: [
        { designId: 'night', start: '22:00', end: '06:00' },
        { designId: 'day', start: '06:00', end: '22:00' },
      ],
    });
    expect(selectPlaylistDesign(wrap, at(21, 59), () => true)!.designId).toBe('day');
    expect(selectPlaylistDesign(wrap, at(22, 0), () => true)!.designId).toBe('night');
    expect(selectPlaylistDesign(wrap, at(5, 59), () => true)!.designId).toBe('night');
    expect(selectPlaylistDesign(wrap, at(6, 0), () => true)!.designId).toBe('day');
  });
});

describe('1.8.0 playlists: deleted designs and monitor/screensaver assignment', () => {
  it('skips a deleted design without breaking the rotation order', () => {
    const p = playlist({ designIds: ['a', 'deleted', 'c'] });
    const exists = (id: string) => id !== 'deleted';
    const t0 = at(8, 0);
    expect(selectPlaylistDesign(p, t0, exists)).toMatchObject({ designId: 'a', nextDesignId: 'c', skipped: 1 });
    expect(selectPlaylistDesign(p, t0 + 5 * 60_000, exists)).toMatchObject({ designId: 'c', nextDesignId: 'a', skipped: 1 });
    expect(selectPlaylistDesign(playlist({ designIds: ['deleted'] }), t0, exists)).toBeNull();
  });

  it('gives a playlist display priority in effective design, screensaver and day/night planning', () => {
    const settings = defaultSettings();
    settings.defaultDesignId = 'preset-default';
    settings.monitors.assignments = { main: 'preset-design' };
    settings.monitors.playlists = { main: 'pl-1' };
    const p = playlist({ designIds: ['a', 'b'], rotateMinutes: 5 });
    const t0 = at(8, 0);
    const exists = (id: string) => ['preset-default', 'preset-design', 'a', 'b'].includes(id);
    const effective = effectiveDesignForMonitor({
      monitor,
      totalMonitors: 1,
      schedules: settings.monitors.dayNight,
      assignments: settings.monitors.assignments,
      defaultDesignId: settings.defaultDesignId,
      now: t0,
      designExists: exists,
      playlists: settings.monitors.playlists,
      playlistList: [p],
    });
    expect(effective).toBe('a');
    expect(effectiveDesignForMonitor({
      monitor: { ...monitor, id: 1, name: 'Second', key: 'second', isPrimary: false },
      totalMonitors: 2,
      schedules: settings.monitors.dayNight,
      assignments: settings.monitors.assignments,
      defaultDesignId: settings.defaultDesignId,
      now: t0,
      designExists: exists,
      playlists: settings.monitors.playlists,
      playlistList: [p],
    })).toBe('preset-default');

    const targets = screensaverMonitorTargets([monitor], settings.monitors.assignments, 'preset-default');
    const scheduled = applyScheduleToScreensaverTargets(targets, [monitor], settings, t0 + 5 * 60_000, exists, [p]);
    expect(scheduled).toEqual([{ monitorId: 0, designId: 'b' }]);
  });

  it('cleans malformed playlist data and keeps times safe', () => {
    const clean = sanitizePlaylist({
      id: 'p1',
      name: '  Night  ',
      shape: 'day',
      designIds: ['a', 'a', 5, 'b'],
      rotateMinutes: 99,
      dayWindows: [{ designId: 'a', start: '22:00', end: '06:00' }, { designId: 'b', start: 'bad', end: 'x' }],
    })!;
    expect(clean.name).toBe('Night');
    expect(clean.designIds).toEqual(['a', 'b']);
    expect(clean.rotateMinutes).toBe(10);
    expect(clean.dayWindows[0]).toEqual({ designId: 'a', start: '22:00', end: '06:00' });
    expect(clean.dayWindows[1]).toMatchObject({ designId: 'b' });
    expect(clean.schemaVersion).toBe(1);
  });
});

describe('1.8.0 playlists: persistence, migration and close guard', () => {
  it('round-trips playlists, assignment and resume position through the store save', async () => {
    const s = new AppStore();
    await s.init();
    const [d1, d2] = [BUILTIN_PRESETS[0].id, BUILTIN_PRESETS[1].id];
    const p = s.createPlaylist('Evening');
    s.renamePlaylist(p.id, 'Evening Mix');
    expect(s.addDesignToPlaylist(p.id, d1)).toBe(true);
    expect(s.addDesignToPlaylist(p.id, d2)).toBe(true);
    expect(s.addDesignToPlaylist(p.id, d1)).toBe(false);
    s.updatePlaylist(p.id, { rotateMinutes: 15 });
    s.movePlaylistDesign(p.id, d2, -1);
    s.assignMonitorTarget('main', `playlist:${p.id}`);
    s.setPlaylistProgress(p.id, d2, 1700000000000);

    await s.persistNow();
    const saved = JSON.parse(mem.get('fsc.state.v1')!);
    expect(saved.schemaVersion).toBe(STATE_SCHEMA_VERSION);
    expect(saved.playlists[0]).toMatchObject({
      name: 'Evening Mix',
      designIds: [d2, d1],
      rotateMinutes: 15,
      resumeDesignId: d2,
      resumeAt: 1700000000000,
    });
    expect(saved.settings.monitors.playlists).toEqual({ main: p.id });

    // Restart: a new store loads the saved playlist and display assignment.
    const restarted = new AppStore();
    await restarted.init();
    expect(restarted.state.schemaVersion).toBe(STATE_SCHEMA_VERSION);
    expect(restarted.state.playlists).toHaveLength(1);
    expect(restarted.state.playlists[0]).toMatchObject({ name: 'Evening Mix', designIds: [d2, d1], rotateMinutes: 15 });
    expect(restarted.state.playlists[0].resumeDesignId).toBe(d2);
    expect(restarted.state.settings.monitors.playlists).toEqual({ main: p.id });

    // Deleting a playlist clears the display assignment.
    expect(restarted.deletePlaylist(p.id)).toBe(true);
    expect(restarted.state.settings.monitors.playlists).toEqual({});
  });

  it('migrates a 1.7.2 save with no playlists and writes schema version 2', async () => {
    const oldSave = {
      version: 1,
      designs: [],
      settings: {
        defaultDesignId: BUILTIN_PRESETS[0].id,
        monitors: { assignments: { main: BUILTIN_PRESETS[0].id } },
      },
      alarms: [],
      collections: [],
      favorites: [],
      migrations: ['hour-cycle-inherit-installs', 'hour-cycle-all-designs'],
    };
    mem.set('fsc.state.v1', JSON.stringify(oldSave));
    const s = new AppStore();
    await s.init();
    expect(s.state.playlists).toEqual([]);
    expect(s.state.settings.monitors.playlists).toEqual({});
    expect(s.state.migrations).toContain(PLAYLISTS_MIGRATION);
    expect(s.state.schemaVersion).toBe(STATE_SCHEMA_VERSION);
    expect(s.state.settings.monitors.assignments).toEqual({ main: BUILTIN_PRESETS[0].id });
    await s.persistNow();
    const written = JSON.parse(mem.get('fsc.state.v1')!);
    expect(written.schemaVersion).toBe(2);
    expect(written.playlists).toEqual([]);
    expect(written.migrations).toContain(PLAYLISTS_MIGRATION);
  });

  it('stops the rotation timer when the clock window closes', () => {
    vi.useFakeTimers();
    const fired = vi.fn();
    const timer = new PlaylistTimer();
    timer.schedule(1_000, fired);
    expect(timer.isRunning()).toBe(true);
    vi.advanceTimersByTime(500);
    // Closing the clock runs the effect cleanup, which calls stop().
    timer.stop();
    expect(timer.isRunning()).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(fired).not.toHaveBeenCalled();
    // Scheduling after close must not start a background timer.
    timer.schedule(100, fired);
    vi.advanceTimersByTime(1_000);
    expect(fired).not.toHaveBeenCalled();
  });
});
