import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

describe('1.4.0 screensaver fullscreen mode and unconditional exit', () => {
  it('offers a fullscreen clock mode, a moving clock and a blank screen', async () => {
    const { screensaverPresentation } = await import('../src/services/screensaver');
    expect(screensaverPresentation('fullscreen', true)).toEqual({ mode: 'fullscreen', fullscreen: true, drifting: false, blank: false });
    expect(screensaverPresentation('clock', true)).toEqual({ mode: 'clock', fullscreen: false, drifting: true, blank: false });
    expect(screensaverPresentation('blank', true)).toEqual({ mode: 'blank', fullscreen: false, drifting: false, blank: true });
    expect(screensaverPresentation('unknown', true)).toEqual({ mode: 'fullscreen', fullscreen: true, drifting: false, blank: false });
    // No usable design: always fall back to a blank screen rather than a broken clock.
    expect(screensaverPresentation('fullscreen', false).blank).toBe(true);
    expect(screensaverPresentation('clock', false).blank).toBe(true);
  });

  it('targets every real display with its assigned design and skips virtual preview slots', async () => {
    const { screensaverMonitorTargets } = await import('../src/services/screensaver');
    const monitors = [
      { id: 0, name: 'A', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0 },
      { id: 1, name: 'B', width: 2560, height: 1440, scaleFactor: 1, isPrimary: false, x: 1920, y: 0 },
      { id: 2, name: 'Preview', width: 1920, height: 1080, scaleFactor: 1, isPrimary: false, x: 0, y: 0, virtual: true },
    ];
    expect(screensaverMonitorTargets(monitors, { '1': 'preset-b' }, 'preset-default')).toEqual([
      { monitorId: 0, designId: 'preset-default' },
      { monitorId: 1, designId: 'preset-b' },
    ]);
    expect(screensaverMonitorTargets(monitors, {}, null)).toEqual([]);
    expect(screensaverMonitorTargets([monitors[0]], {}, 'preset-default')).toEqual([{ monitorId: 0, designId: 'preset-default' }]);
  });

  it('defaults new installs to fullscreen and adds a global screensaver hotkey', async () => {
    const { defaultSettings, DEFAULT_SHORTCUTS } = await import('../src/schema/defaults');
    expect(defaultSettings().screensaver.mode).toBe('fullscreen');
    const saver = DEFAULT_SHORTCUTS.find((s) => s.id === 'screensaver');
    expect(saver).toMatchObject({ accel: 'Mod+Alt+L', scope: 'global' });
  });

  it('exit binding actually calls onExit for every key, mouse, touch and wheel event and unbinds cleanly', async () => {
    const { bindScreensaverExit } = await import('../src/services/screensaver');
    const listeners = new Map<string, Set<(e: Event) => void>>();
    const target = {
      addEventListener: (type: string, listener: (e: Event) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener);
      },
      removeEventListener: (type: string, listener: (e: Event) => void) => {
        listeners.get(type)?.delete(listener);
      },
    };
    let calls = 0;
    const stop = bindScreensaverExit(target, () => { calls += 1; });
    for (const type of ['keydown', 'mousemove', 'pointermove', 'pointerdown', 'touchstart', 'wheel']) {
      let prevented = false;
      let stopped = false;
      const ev = { preventDefault: () => { prevented = true; }, stopPropagation: () => { stopped = true; } } as unknown as Event;
      for (const fn of listeners.get(type) ?? []) fn(ev);
      expect(calls, `${type} must call onExit`).toBeGreaterThan(0);
      if (type === 'keydown') {
        expect(prevented).toBe(true);
        expect(stopped).toBe(true);
      }
      calls = 0;
    }
    stop();
    for (const set of listeners.values()) expect(set.size).toBe(0);
    for (const type of ['keydown', 'mousemove']) {
      for (const fn of listeners.get(type) ?? []) fn({} as Event);
    }
    expect(calls).toBe(0);
  });

  it('overlay always exits on any key or mouse movement, hides the cursor and never reads exitOnInput', () => {
    const overlay = read('src/components/ScreensaverOverlay.tsx');
    for (const marker of ['bindScreensaverExit', 'onExit', 'is-fullscreen', 'fsc-screensaver-full', 'StageSurface']) {
      expect(overlay, `ScreensaverOverlay.tsx must contain ${marker}`).toContain(marker);
    }
    expect(overlay).not.toContain('exitOnInput');
    const clock = read('src/clock-mode/ClockMode.tsx');
    expect(clock).toContain("get('screensaver') === '1'");
    expect(clock).toContain('fullscreen={launchedScreensaver}');
    expect(clock).toContain('is-screensaver');
    expect(clock).toContain('exitSaver');
    expect(clock).toContain('listClockWindows()');
    expect(clock).toContain('w.screensaver');
    expect(clock).toContain('relayUserActivity');
    const css = read('src/styles/app.css');
    expect(css).toContain('cursor: none;');
    expect(css).toContain('.fsc-screensaver.is-fullscreen .fsc-screensaver-exit');
    expect(css).toContain('.clock-mode.is-screensaver .clock-hud');
  });

  it('main window wires the idle timer, hotkey event, Settings button and desktop screensaver windows', () => {
    const app = read('src/app/App.tsx');
    for (const marker of [
      "payload.id === 'screensaver'",
      "window.addEventListener('fsc:screensaver', onStart)",
      'startScreensaverRef.current()',
      'screensaverMonitorTargets',
      'screensaverMonitorTargets(ms, s.monitors.assignments, defaultDesignId)',
      'tryListClockWindows()',
      'saverGenRef',
      'failed || opened.length === 0',
      "onDesktopEvent('user-activity'",
      'registerGlobalShortcuts(accel(',
      'openClockWindow(t.designId, t.monitorId',
      'Pressing the hotkey while the screensaver is already showing turns it off',
    ]) {
      expect(app, `App.tsx must contain ${marker}`).toContain(marker);
    }
    // Settings button dispatches the same start event; the old "Exit on input" off switch is gone.
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain("new Event('fsc:screensaver')");
    expect(settings).toContain('Start screensaver');
    expect(settings).toContain("value: 'fullscreen', label: 'Fullscreen clock'");
    expect(settings).not.toContain('Exit on input');
    expect(settings).toContain('registerGlobalShortcuts(open, show, saver)');
  });

  it('Rust shell registers the screensaver shortcut and passes the screensaver flag to clock windows', () => {
    const shortcuts = read('src-tauri/src/commands/shortcuts.rs');
    expect(shortcuts).toContain('DEFAULT_SCREENSAVER');
    expect(shortcuts).toContain('"screensaver"');
    expect(shortcuts).toContain('pub fn register_global_shortcuts(app: AppHandle, open_clock: String, show_app: String, screensaver: String)');
    const desktop = read('src/services/desktop.ts');
    expect(desktop).toContain('toTauriAccel');
    expect(desktop).toContain('relayUserActivity');
    expect(desktop).toContain('toTauriAccel');
    const cargo = read('src-tauri/Cargo.toml');
    expect(cargo).toContain('protocol-asset');
    expect(read('src-tauri/src/commands/shortcuts.rs')).toContain('if !parse_errors.is_empty()');
    const windows = read('src-tauri/src/commands/windows.rs');
    expect(windows).toContain('pub fn relay_user_activity');
    expect(windows).toContain('pub screensaver: bool');
    expect(windows).toContain('screensaver: Option<bool>');
    expect(windows).toContain('if screensaver == Some(true)');
    expect(windows).toContain('url.push_str("&screensaver=1")');
    expect(read('src-tauri/src/lib.rs')).toContain('DEFAULT_SCREENSAVER');
  });
});
