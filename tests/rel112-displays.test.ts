import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  displayFingerprint,
  displayIdentity,
  displayLegacyKey,
  matchDisplay,
  resolveSavedWindowMonitor,
  type MonitorLike,
} from '../src/services/monitors';
import {
  applyDisplayReconcile,
  forgetMissingDisplay,
  keepFallbackSetup,
  migrateDisplayKeyedMap,
  reconcileDisplaySetup,
  sanitizeKnownDisplays,
  sanitizeParked,
} from '../src/services/displays';
import { defaultSettings } from '../src/schema/defaults';
import { STATE_SCHEMA_VERSION, DISPLAYS_MIGRATION } from '../src/services/playlist';
import { stateFromPersisted } from '../src/store/stateHydration';

const LEFT: MonitorLike = {
  id: 0,
  name: 'Dell U2723QE',
  width: 3840,
  height: 2160,
  scaleFactor: 1.5,
  isPrimary: false,
  x: -3840,
  y: 0,
};
const RIGHT: MonitorLike = {
  id: 1,
  name: 'LG UltraFine',
  width: 2560,
  height: 1440,
  scaleFactor: 1,
  isPrimary: true,
  x: 0,
  y: 0,
};
const SWAPPED: MonitorLike[] = [{ ...RIGHT, id: 0 }, { ...LEFT, id: 1 }];
const LEFT_KEY = displayFingerprint(LEFT);

function reconcile(monitors: MonitorLike[], extra: Partial<Parameters<typeof reconcileDisplaySetup>[0]> = {}) {
  return reconcileDisplaySetup({
    designIds: ['d1', 'd2', 'd3'],
    playlistIds: ['p1'],
    defaultDesignId: 'd2',
    designNames: { d1: 'Left design', d2: 'Default design', d3: 'Third design' },
    now: '2026-12-23T10:00:00.000Z',
    ...extra,
    monitors,
  });
}

describe('1.12 display identity matching', () => {
  it('uses name + size + position, not the enumeration slot', () => {
    expect(LEFT_KEY).toBe('Dell_U2723QE-3840x2160@-3840,0');
    expect(displayFingerprint(RIGHT)).toBe('LG_UltraFine-2560x1440@0,0');
    expect(displayLegacyKey(LEFT)).toBe('Dell_U2723QE-3840x2160');
    expect(displayIdentity({ ...LEFT, key: LEFT_KEY })).toBe(LEFT_KEY);
  });

  it('matches a saved display after enumeration order changes', () => {
    expect(matchDisplay(SWAPPED, LEFT_KEY)?.id).toBe(1);
    expect(matchDisplay(SWAPPED, 'LG_UltraFine-2560x1440@0,0')?.id).toBe(0);
    expect(matchDisplay([RIGHT, LEFT], LEFT_KEY)?.name).toBe('Dell U2723QE');
    expect(matchDisplay([LEFT, RIGHT], '1')?.name).toBe('LG UltraFine');
  });

  it('resolves legacy name + size keys and a unique name after a resolution change', () => {
    expect(matchDisplay(SWAPPED, displayLegacyKey(LEFT))?.name).toBe('Dell U2723QE');
    const resized: MonitorLike = { ...LEFT, width: 2560, height: 1440, x: -2560 };
    expect(matchDisplay([resized, RIGHT], LEFT_KEY)?.width).toBe(2560);
    // Two displays with the same name are never guessed by name alone.
    const twin: MonitorLike = { ...resized, id: 2, x: -5120 };
    expect(matchDisplay([resized, twin], LEFT_KEY)).toBeNull();
  });

  it('matches a saved clock window display by identity after a swap', () => {
    expect(resolveSavedWindowMonitor(SWAPPED, LEFT_KEY)?.id).toBe(1);
  });
});

describe('1.12 redock restore and parking', () => {
  const both = [LEFT, RIGHT];
  const afterReconcile = reconcile(both, { assignments: { [LEFT_KEY]: 'd1', [displayFingerprint(RIGHT)]: 'd3' } });

  it('parks the absent display and keeps the remaining display working', () => {
    const undocked = reconcile([{ ...RIGHT, id: 0 }], afterReconcile);
    expect(undocked.parked[LEFT_KEY]).toBe('design:d1');
    expect(undocked.assignments[displayFingerprint(RIGHT)]).toBe('d3');
    expect(undocked.missingDisplays.map((d) => d.key)).toEqual([LEFT_KEY]);
    expect(undocked.placed).toHaveLength(1);
    expect(undocked.placed[0].designId).toBe('d3');
    expect(undocked.fallbackNotice).toBeNull();
  });

  it('restores the parked design to the same display after redock, even in a new slot', () => {
    const undocked = reconcile([{ ...RIGHT, id: 0 }], afterReconcile);
    const redocked = reconcile([{ ...RIGHT, id: 1 }, { ...LEFT, id: 0 }], undocked);
    expect(redocked.assignments[LEFT_KEY]).toBe('d1');
    expect(redocked.assignments[displayFingerprint(RIGHT)]).toBe('d3');
    expect(redocked.parked).toEqual({});
    expect(redocked.restoredKeys).toEqual([LEFT_KEY]);
    expect(redocked.placed.map((p) => p.displayKey).sort()).toEqual([LEFT_KEY, displayFingerprint(RIGHT)].sort());
    // It must not land on the other monitor.
    expect(redocked.assignments[displayFingerprint(RIGHT)]).not.toBe('d1');
  });

  it('keeps a playlist parked and restores it as a playlist', () => {
    const base = reconcile(both, { playlists: { [LEFT_KEY]: 'p1' } });
    const undocked = reconcile([{ ...RIGHT, id: 0 }], base);
    expect(undocked.parked[LEFT_KEY]).toBe('playlist:p1');
    expect(undocked.placed[0].playlistId).toBeNull();
    const redocked = reconcile(both, undocked);
    expect(redocked.playlists[LEFT_KEY]).toBe('p1');
    expect(redocked.placed.find((p) => p.displayKey === LEFT_KEY)?.playlistId).toBe('p1');
  });

  it('moves an assignment across a resolution change and drops the stale saved display', () => {
    const resized: MonitorLike = { ...LEFT, width: 2560, height: 1440, x: -2560 };
    const res = reconcile([resized, RIGHT], { assignments: { [LEFT_KEY]: 'd1' } });
    const newKey = displayFingerprint(resized);
    expect(res.assignments[newKey]).toBe('d1');
    expect(res.assignments[LEFT_KEY]).toBeUndefined();
    expect(res.parked).toEqual({});
    expect(res.knownDisplays.some((d) => d.key === LEFT_KEY)).toBe(false);
    expect(res.missingDisplays).toEqual([]);
  });

  it('does not keep an obsolete known display when the same display changes size', () => {
    const resized: MonitorLike = { ...LEFT, width: 2560, height: 1440, x: -2560 };
    const res = reconcile([resized, RIGHT], {
      knownDisplays: [{ key: LEFT_KEY, name: LEFT.name, width: 3840, height: 2160, x: -3840, y: 0, scaleFactor: 1.5, lastSeenAt: '2026-12-01T00:00:00.000Z' }],
    });
    expect(res.knownDisplays.map((d) => d.key).sort()).toEqual([displayFingerprint(RIGHT), displayFingerprint(resized)].sort());
  });
});

describe('1.12 hot-plug re-placement', () => {
  it('places one clock per display, never overlapping or off-screen, even with swapped slots', () => {
    const res = reconcile(SWAPPED, { assignments: { [LEFT_KEY]: 'd1' }, defaultDesignId: 'd2' });
    expect(res.placed).toHaveLength(2);
    const seen = new Set<string>();
    for (const target of res.placed) {
      expect(seen.has(target.displayKey)).toBe(false);
      seen.add(target.displayKey);
      const m = target.monitor;
      expect(target.placement.x).toBeGreaterThanOrEqual(m.x);
      expect(target.placement.y).toBeGreaterThanOrEqual(m.y);
      expect(target.placement.x + target.placement.width).toBeLessThanOrEqual(m.x + m.width);
      expect(target.placement.y + target.placement.height).toBeLessThanOrEqual(m.y + m.height);
      expect(target.designId ?? target.playlistId).toBeTruthy();
    }
    expect(res.placed.find((p) => p.displayKey === LEFT_KEY)?.designId).toBe('d1');
    expect(res.placed.find((p) => p.displayKey === displayFingerprint(RIGHT))?.designId).toBe('d2');
  });

  it('places a new hot-plugged display instead of leaving it empty', () => {
    const base = reconcile([LEFT, RIGHT], { assignments: { [LEFT_KEY]: 'd1' } });
    const extra: MonitorLike = { id: 2, name: 'Studio Display', width: 5120, height: 2880, scaleFactor: 2, isPrimary: false, x: 2560, y: 0 };
    const res = reconcile([LEFT, RIGHT, extra], base);
    expect(res.placed).toHaveLength(3);
    const added = res.placed.find((p) => p.displayKey === displayFingerprint(extra));
    expect(added).toBeTruthy();
    expect(added!.designId).toBe('d2');
    const a = added!.placement;
    const b = res.placed.find((p) => p.displayKey === displayFingerprint(RIGHT))!.placement;
    const overlap = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
    expect(overlap).toBe(false);
  });

  it('dedupes mirrored displays that share one rectangle', () => {
    const mirror: MonitorLike = { ...RIGHT, id: 2, name: 'LG UltraFine' };
    const res = reconcile([RIGHT, mirror], {});
    expect(res.placed).toHaveLength(1);
  });

  it('uses preview displays in the browser when every monitor is virtual', () => {
    const preview: MonitorLike = { ...RIGHT, virtual: true, name: 'Studio Display 27 (preview)', key: 'Studio_Display_27_preview-2560x1440@-2560,0' };
    const res = reconcile([preview], { assignments: { [preview.key!]: 'd1' } });
    expect(res.placed).toHaveLength(1);
    expect(res.placed[0].designId).toBe('d1');
  });
});

describe('1.12 missing-display fallback', () => {
  it('falls back to a sensible default on the primary display with a one-line notice', () => {
    const res = reconcile([{ ...RIGHT, id: 0 }], { assignments: { [LEFT_KEY]: 'd1' }, defaultDesignId: 'd3' });
    const primaryKey = displayFingerprint(RIGHT);
    expect(res.assignments[primaryKey]).toBe('d3');
    expect(res.parked[LEFT_KEY]).toBe('design:d1');
    expect(res.fallbackNotice?.message).toContain('Third design');
    expect(res.fallbackNotice?.message).toContain('LG UltraFine');
    expect(res.fallbackNotice?.message).not.toContain('\n');
    expect(res.fallbackNotice?.id).toContain(LEFT_KEY);
    expect(res.placed).toHaveLength(1);
    expect(res.placed[0].designId).toBe('d3');
    expect(res.placed[0].monitor.isPrimary).toBe(true);
  });

  it('keeps the notice while the fallback is showing, then suppresses it once kept', () => {
    const onlyRight = [{ ...RIGHT, id: 0 }];
    const first = reconcile(onlyRight, { assignments: { [LEFT_KEY]: 'd1' } });
    expect(first.fallbackNotice).not.toBeNull();
    const second = reconcile(onlyRight, first);
    expect(second.fallbackNotice?.id).toBe(first.fallbackNotice?.id);
    expect(second.fallbackNotice?.message).toBe(first.fallbackNotice?.message);
    const kept = keepFallbackSetup(onlyRight, applyDisplayReconcile(defaultSettings(), second).monitors);
    expect(kept.fallbackAck).toBe(first.fallbackNotice?.id);
    expect(kept.fallbackNotice).toBeNull();
    expect(kept.parked).toEqual({});
    expect(kept.knownDisplays!.map((d) => d.key)).toEqual([displayFingerprint(RIGHT)]);
    const third = reconcile(onlyRight, { ...second, ...kept });
    expect(third.fallbackNotice).toBeNull();
    expect(third.assignments[displayFingerprint(RIGHT)]).toBe('d2');
  });

  it('warns when a saved clock window points at a missing display', () => {
    const res = reconcile([{ ...RIGHT, id: 0 }], {
      assignments: { [displayFingerprint(RIGHT)]: 'd3' },
      savedWindows: [{ monitorKey: LEFT_KEY }],
    });
    expect(res.fallbackNotice?.message).toContain('clock window');
    expect(res.assignments[displayFingerprint(RIGHT)]).toBe('d3');
    expect(res.placed).toHaveLength(1);
  });

  it('clears the notice when the missing display returns', () => {
    const onlyRight = [{ ...RIGHT, id: 0 }];
    const first = reconcile(onlyRight, { assignments: { [LEFT_KEY]: 'd1' } });
    const back = reconcile([LEFT, RIGHT], first);
    expect(back.fallbackNotice).toBeNull();
    expect(back.assignments[LEFT_KEY]).toBe('d1');
  });

  it('forgets a missing display and its parked setup', () => {
    const onlyRight = [{ ...RIGHT, id: 0 }];
    const first = reconcile(onlyRight, { assignments: { [LEFT_KEY]: 'd1' } });
    const kept = forgetMissingDisplay(applyDisplayReconcile(defaultSettings(), first).monitors, LEFT_KEY);
    expect(sanitizeKnownDisplays(kept.knownDisplays).some((d) => d.key === LEFT_KEY)).toBe(false);
    expect(sanitizeParked(kept.parked)).toEqual({});
    expect(kept.assignments[LEFT_KEY]).toBeUndefined();
  });
});

describe('1.12 state schema v3 and save round-trip', () => {
  const v2Save = {
    version: 1,
    schemaVersion: 2,
    designs: [],
    playlists: [],
    settings: {
      ...defaultSettings(),
      monitors: {
        ...defaultSettings().monitors,
        assignments: { '0': 'd1', primary: 'd2' },
        playlists: { '1': 'p1' },
        knownDisplays: [{ key: LEFT_KEY, name: 'Dell U2723QE', width: 3840, height: 2160, x: -3840, y: 0, scaleFactor: 1.5, lastSeenAt: '2026-12-20T00:00:00.000Z' }],
        parked: { [LEFT_KEY]: 'design:d1' },
        fallbackNotice: { id: 'display-fallback:x', message: 'One line', at: '2026-12-20T00:00:00.000Z' },
        fallbackAck: 'display-fallback:old',
      },
    },
    alarms: [],
    collections: [],
    favorites: [],
    history: [],
    backups: [],
    migrations: [],
  };

  it('migrates v2 to the current schema and keeps the new display fields', () => {
    expect(STATE_SCHEMA_VERSION).toBe(4);
    expect(DISPLAYS_MIGRATION).toBe('displays-v3');
    const migrated = stateFromPersisted(v2Save as never, []);
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.migrations).toContain(DISPLAYS_MIGRATION);
    expect(migrated.settings.monitors.knownDisplays).toHaveLength(1);
    expect(migrated.settings.monitors.parked![LEFT_KEY]).toBe('design:d1');
    expect(migrated.settings.monitors.fallbackNotice?.message).toBe('One line');
    expect(migrated.settings.monitors.fallbackAck).toBe('display-fallback:old');
    // Slot-keyed assignments survive for reconciliation to map to identities.
    expect(migrated.settings.monitors.assignments['0']).toBe('d1');
  });

  it('round-trips a saved payload without losing display state', () => {
    const migrated = stateFromPersisted(v2Save as never, []);
    const payload = {
      version: 1,
      schemaVersion: migrated.schemaVersion,
      designs: migrated.designs,
      playlists: migrated.playlists,
      settings: migrated.settings,
      alarms: migrated.alarms,
      collections: migrated.collections,
      favorites: migrated.favorites,
      history: migrated.history,
      migrations: migrated.migrations,
      revision: 0,
    };
    const again = stateFromPersisted(JSON.parse(JSON.stringify(payload)) as never, []);
    expect(again.schemaVersion).toBe(4);
    expect(again.settings.monitors.knownDisplays).toEqual(migrated.settings.monitors.knownDisplays);
    expect(again.settings.monitors.parked).toEqual(migrated.settings.monitors.parked);
    expect(again.settings.monitors.fallbackNotice).toEqual(migrated.settings.monitors.fallbackNotice);
    expect(again.settings.monitors.fallbackAck).toBe(migrated.settings.monitors.fallbackAck);
    expect(again.migrations).toContain(DISPLAYS_MIGRATION);
  });

  it('migrates keyed care, day/night and override maps to display identities', () => {
    const maps = migrateDisplayKeyedMap({ '0': { alwaysOnTop: true } }, [LEFT, RIGHT]);
    expect(maps[LEFT_KEY]).toEqual({ alwaysOnTop: true });
    expect(maps['0']).toBeUndefined();
  });
});

describe('1.12 source wiring', () => {
  const read = (p: string) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

  it('ships the Displays section, fallback bar and Windows watcher markers', () => {
    const settings = read('src/settings/Settings.tsx');
    const app = read('src/app/App.tsx');
    const css = read('src/styles/app.css');
    const rustDisplay = read('src-tauri/src/commands/display.rs');
    const rustWindows = read('src-tauri/src/commands/windows.rs');
    const rustLib = read('src-tauri/src/lib.rs');
    expect(settings).toContain('className="card displays-card"');
    expect(settings).toContain('Not connected');
    expect(settings).toContain('display-row-controls');
    expect(app).toContain('display-fallback-bar');
    expect(app).toContain('Keep this');
    expect(css).toContain('.display-fallback-bar');
    expect(css).toContain('.display-row-controls');
    expect(rustDisplay).toContain('monitor_key_stem');
    expect(rustDisplay).toContain('@');
    expect(rustWindows).toContain('display_key');
    expect(rustWindows).toContain('primary_index');
    expect(rustLib).toContain('displays-changed');
  });
});
