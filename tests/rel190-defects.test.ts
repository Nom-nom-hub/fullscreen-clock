import { describe, expect, it } from 'vitest';
import { selectPlaylistDesign, windowMatchesMinute } from '../src/services/playlist';
import { screensaverMonitorTargets } from '../src/services/screensaver';
import type { DesignPlaylist } from '../src/schema/types';
import type { MonitorLike } from '../src/services/monitors';

const day = (windows: DesignPlaylist['dayWindows']): DesignPlaylist => ({
  schemaVersion: 1,
  id: 'pl-day',
  name: 'Day',
  shape: 'day',
  designIds: windows.map((w) => w.designId),
  rotateMinutes: 10,
  dayWindows: windows,
  resumeDesignId: null,
  resumeAt: null,
  createdAt: new Date(2026, 11, 23, 8, 0, 0, 0).toISOString(),
  updatedAt: new Date(2026, 11, 23, 8, 0, 0, 0).toISOString(),
});

const at = (h: number, m: number) => new Date(2026, 11, 23, h, m, 0, 0).getTime();

describe('1.9.0 defect pass: playlist day windows', () => {
  it('does not treat a zero-length window as all day, but keeps 00:00 to 00:00 as a full day', () => {
    expect(windowMatchesMinute({ designId: 'a', start: '09:00', end: '09:00' }, 9 * 60)).toBe(false);
    expect(windowMatchesMinute({ designId: 'a', start: '09:00', end: '09:00' }, 15 * 60)).toBe(false);
    expect(windowMatchesMinute({ designId: 'a', start: '00:00', end: '00:00' }, 15 * 60)).toBe(true);
    const p = day([
      { designId: 'later', start: '10:00', end: '18:00' },
      { designId: 'empty', start: '09:00', end: '09:00' },
    ]);
    // 09:00 is a gap, so selection falls back to the first window instead of matching the empty window.
    expect(selectPlaylistDesign(p, at(9, 0), () => true)!.designId).toBe('later');
  });
});

describe('1.9.0 defect pass: screensaver targets', () => {
  const monitors: MonitorLike[] = [
    { id: 0, name: 'Main', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0, key: 'main' },
    { id: 1, name: 'Side', width: 1920, height: 1080, scaleFactor: 1, isPrimary: false, x: 1920, y: 0, key: 'side' },
  ];

  it('keeps a valid per-display assignment when the default design is missing', () => {
    expect(screensaverMonitorTargets(monitors, { main: 'preset-b' }, null)).toEqual([{ monitorId: 0, designId: 'preset-b' }]);
  });

  it('still returns no targets when neither a default nor any assignment exists', () => {
    expect(screensaverMonitorTargets(monitors, {}, null)).toEqual([]);
  });
});
