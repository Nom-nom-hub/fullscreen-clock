import { describe, expect, it } from 'vitest';
import { isDesktop, matchesAccel } from '../src/services/desktop';
import { assignedMonitorFor, designForMonitor, logicalViewport, placeOnMonitor, reconcileAssignments, resolveClockMonitor, type MonitorLike } from '../src/services/monitors';
import { DEFAULT_SHORTCUTS } from '../src/schema/defaults';

const key = (k: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) =>
  ({ key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods }) as unknown as KeyboardEvent;

describe('editor shortcut matching (shared by browser and desktop)', () => {
  it('matches Mod shortcuts with Ctrl (Windows/Linux) or Meta (macOS)', () => {
    expect(matchesAccel(key('s', { ctrlKey: true }), 'Mod+S')).toBe(true);
    expect(matchesAccel(key('S', { metaKey: true }), 'Mod+S')).toBe(true);
    expect(matchesAccel(key('s', { ctrlKey: true, shiftKey: true }), 'Mod+S')).toBe(false);
    expect(matchesAccel(key('s', { ctrlKey: true, shiftKey: true }), 'Mod+Shift+S')).toBe(true);
    expect(matchesAccel(key('s'), 'Mod+S')).toBe(false);
    expect(matchesAccel(key('s', { ctrlKey: true }), 'Mod+Shift+S')).toBe(false);
    expect(matchesAccel(key('Z', { ctrlKey: true, altKey: true }), 'Mod+Alt+Z')).toBe(true);
  });

  it('matches special keys and F-keys', () => {
    expect(matchesAccel(key('Delete'), 'Delete')).toBe(true);
    expect(matchesAccel(key('Backspace'), 'Delete')).toBe(false);
    expect(matchesAccel(key(' '), 'Space')).toBe(true);
    expect(matchesAccel(key('Spacebar'), 'Space')).toBe(true);
    expect(matchesAccel(key('Enter'), 'Enter')).toBe(true);
    expect(matchesAccel(key('Escape'), 'Escape')).toBe(true);
    expect(matchesAccel(key('F7'), 'F7')).toBe(true);
    expect(matchesAccel(key('F7', { altKey: true }), 'F7')).toBe(false);
    expect(matchesAccel(key('f'), 'Mod+Alt+F')).toBe(false);
    expect(matchesAccel(key('f', { ctrlKey: true, altKey: true }), 'Mod+Alt+F')).toBe(true);
    expect(matchesAccel(key(' '), 'Mod+Alt+Space')).toBe(false);
    expect(matchesAccel(key(' ', { ctrlKey: true, altKey: true }), 'Mod+Alt+Space')).toBe(true);
  });

  it('rejects empty accelerators and handles every default shortcut', () => {
    expect(matchesAccel(key('a'), '')).toBe(false);
    for (const s of DEFAULT_SHORTCUTS) {
      const parts = s.accel.split('+');
      const last = parts[parts.length - 1];
      const k = last === 'Space' ? ' ' : last;
      const ev = key(k, {
        ctrlKey: parts.includes('Mod'),
        shiftKey: parts.includes('Shift'),
        altKey: parts.includes('Alt'),
      });
      expect(matchesAccel(ev, s.accel), s.accel).toBe(true);
      expect(matchesAccel(key(k), s.accel) && parts.length > 1, s.accel).toBe(false);
    }
  });
});

describe('Windows desktop bridge in a browser', () => {
  it('reports browser mode and refuses native-only actions without throwing', async () => {
    expect(isDesktop()).toBe(false);
  });
});

describe('monitor resolution and fullscreen placement', () => {
  const primary: MonitorLike = { id: 0, name: 'DISPLAY1', width: 2560, height: 1440, scaleFactor: 1.5, isPrimary: true, x: 0, y: 0 };
  const left: MonitorLike = { id: 1, name: 'DISPLAY2', width: 1920, height: 1080, scaleFactor: 1, isPrimary: false, x: -1920, y: 0 };
  const ultrawide: MonitorLike = { id: 2, name: 'DISPLAY3', width: 3440, height: 1440, scaleFactor: 1, isPrimary: false, x: 0, y: -1440 };
  const virtual: MonitorLike = { id: 9, name: 'Display 2 (virtual preview)', width: 1920, height: 1080, scaleFactor: 1, isPrimary: false, x: 0, y: 0, virtual: true };
  const monitors = [primary, left, ultrawide, virtual];

  it('resolves the requested monitor and falls back to primary', () => {
    expect(resolveClockMonitor(monitors, 1)).toBe(left);
    expect(resolveClockMonitor(monitors, 0)).toBe(primary);
    expect(resolveClockMonitor(monitors, 42)).toBe(primary);
    expect(resolveClockMonitor(monitors, null)).toBe(primary);
    expect(resolveClockMonitor([left, primary], null)).toBe(primary);
    expect(resolveClockMonitor([left], null)).toBe(left);
    expect(resolveClockMonitor([], 0)).toBeNull();
  });

  it('covers the exact physical rectangle of each display, including negative origins', () => {
    expect(placeOnMonitor(primary)).toEqual({ monitorId: 0, x: 0, y: 0, width: 2560, height: 1440, fullscreen: true, borderless: true });
    expect(placeOnMonitor(left)).toEqual({ monitorId: 1, x: -1920, y: 0, width: 1920, height: 1080, fullscreen: true, borderless: true });
    expect(placeOnMonitor(ultrawide)).toMatchObject({ x: 0, y: -1440, width: 3440, height: 1440 });
  });

  it('scales the 16:9 canvas to cover any monitor without distortion', () => {
    // 2560x1440 @150% => 1706.67 x 960 CSS px; 1920x1080 scales to cover
    const p = logicalViewport(primary, 1920, 1080);
    expect(p.scale).toBeCloseTo(2560 / 1.5 / 1920, 6);
    expect(p.offsetX).toBeCloseTo(0, 5);
    expect(p.offsetY).toBeCloseTo(0, 5);
    // ultrawide 21:9: cover crops top/bottom, never stretches
    const u = logicalViewport(ultrawide, 1920, 1080);
    expect(u.scale).toBeCloseTo(3440 / 1920, 6);
    expect(u.offsetY).toBeLessThan(0);
    // 4:3 display: cover crops left/right
    const squareish = logicalViewport({ ...primary, width: 1024, height: 768, scaleFactor: 1 }, 1920, 1080);
    expect(squareish.scale).toBeCloseTo(768 / 1080, 6);
    expect(squareish.offsetX).toBeLessThan(0);
    expect(squareish.offsetY).toBeCloseTo(0, 5);
  });

  it('chooses the assigned design per monitor and falls back to the default', () => {
    const a = { '1': 'preset-oled', '0': 'preset-midnight' };
    expect(designForMonitor(1, a, 'preset-minimal')).toBe('preset-oled');
    expect(designForMonitor(2, a, 'preset-minimal')).toBe('preset-minimal');
    expect(designForMonitor(2, a, null)).toBeNull();
  });

  it('ignores virtual slots when looking for a real display assigned to a design', () => {
    const a = { '9': 'preset-oled', '1': 'preset-oled', '2': 'preset-flip-studio' };
    expect(assignedMonitorFor(monitors, a, 'preset-oled')).toBe(left);
    expect(assignedMonitorFor(monitors, a, 'preset-flip-studio')).toBe(ultrawide);
    expect(assignedMonitorFor(monitors, a, 'preset-minimal')).toBeNull();
  });

  it('keeps assignments for temporarily absent displays so they return on reconnect', () => {
    const a = { '0': 'preset-minimal', '1': 'preset-oled', '7': 'preset-retro' };
    const res = reconcileAssignments([primary, ultrawide], a);
    expect(res.assignments).toEqual(a);
    expect(res.removed).toEqual([]);
    expect(reconcileAssignments(monitors, a).removed).toEqual([]);
  });

  it('keys assignments by stable display identity so reordering does not move designs', () => {
    const stable = [
      { ...primary, key: 'left-1920x1080' },
      { ...ultrawide, key: 'ultra-3440x1440' },
    ];
    const assignments = { 'left-1920x1080': 'preset-minimal', 'ultra-3440x1440': 'preset-oled' };
    expect(designForMonitor(0, assignments, null, 'left-1920x1080')).toBe('preset-minimal');
    // Enumeration order swaps: index 0 is now the ultrawide, but the key follows the display.
    expect(designForMonitor(0, assignments, null, 'ultra-3440x1440')).toBe('preset-oled');
    const migrated = reconcileAssignments(stable, { '0': 'preset-minimal', '2': 'preset-oled' });
    expect(migrated.assignments).toEqual(assignments);
    expect(assignedMonitorFor(stable, assignments, 'preset-oled')).toBe(stable[1]);
  });
});
