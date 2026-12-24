import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createAppSettingsNavigationListener,
  createSettingsSectionListener,
  goToSettings,
  isSettingsNavigate,
  rememberSettingsSection,
  settingsSectionFromDetail,
  takeSettingsSection,
} from '../src/services/navigate';
import {
  PendingOpenQueue,
  normalizeOpenDesignRequest,
  startPendingOpenHandshake,
  takeReadyOpenDesign,
} from '../src/services/pendingOpen';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');

interface FakeDoc {
  addEventListener: (type: string, fn: (e: { detail?: unknown }) => void) => void;
  removeEventListener: (type: string, fn: (e: { detail?: unknown }) => void) => void;
  dispatchEvent: (ev: { type: string; detail?: unknown }) => boolean;
}

/** Runs a callback with a minimal document + CustomEvent in the node test environment. */
function withFakeDocument<T>(run: (seen: unknown[]) => T): T {
  const g = globalThis as unknown as { document?: unknown; CustomEvent?: unknown };
  const prevDoc = g.document;
  const prevCustom = g.CustomEvent;
  const listeners: Array<(e: { detail?: unknown }) => void> = [];
  const seen: unknown[] = [];
  class FakeCustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      this.type = type;
      this.detail = init?.detail;
    }
  }
  const doc: FakeDoc = {
    addEventListener: (type, fn) => {
      if (type === 'fsc:navigate') listeners.push(fn);
    },
    removeEventListener: (type, fn) => {
      const i = listeners.indexOf(fn);
      if (type === 'fsc:navigate' && i >= 0) listeners.splice(i, 1);
    },
    dispatchEvent: (ev) => {
      if (ev.type === 'fsc:navigate') {
        seen.push(ev.detail);
        for (const fn of listeners.slice()) fn(ev);
      }
      return true;
    },
  };
  g.document = doc;
  g.CustomEvent = FakeCustomEvent;
  try {
    return run(seen);
  } finally {
    g.document = prevDoc;
    g.CustomEvent = prevCustom;
  }
}

describe('cross-page navigation (PR #2: Utilities > Weather settings)', () => {
  it('goToSettings dispatches the section on fsc:navigate and the app listener accepts it', () => {
    withFakeDocument((seen) => {
      const got: unknown[] = [];
      const detailListener = (e: Event) => got.push((e as CustomEvent<string>).detail);
      const appHandler = createAppSettingsNavigationListener((section) => rememberSettingsSection(section));
      document.addEventListener('fsc:navigate', detailListener);
      document.addEventListener('fsc:navigate', appHandler);
      try {
        goToSettings('weather');
        expect(seen).toEqual(['settings:weather']);
        expect(got).toEqual(['settings:weather']);
        expect(settingsSectionFromDetail('settings:weather')).toBe('weather');
        expect(isSettingsNavigate('settings:weather')).toBe(true);
        // The accepted navigation leaves the section for Settings to consume once.
        expect(takeSettingsSection()).toBe('weather');
        expect(takeSettingsSection()).toBeNull();
      } finally {
        document.removeEventListener('fsc:navigate', detailListener);
        document.removeEventListener('fsc:navigate', appHandler);
      }
    });
  });

  it('a canceled settings navigation never leaves a section pending', () => {
    withFakeDocument(() => {
      // The shell defers the accepted callback until a dirty-draft prompt is answered.
      const requests: Array<string | null> = [];
      const appHandler = createAppSettingsNavigationListener((section) => requests.push(section));
      document.addEventListener('fsc:navigate', appHandler);
      goToSettings('weather');
      expect(requests).toEqual(['weather']);
      // Simulate Cancel: the accepted callback is not run, so nothing is remembered.
      expect(takeSettingsSection()).toBeNull();
      document.removeEventListener('fsc:navigate', appHandler);
      const app = read('src/app/App.tsx');
      expect(app).toContain("requestEnv('settings', () => rememberSettingsSection(requested))");
    });
  });

  it('goToSettings without a section clears a stale section request', () => {
    withFakeDocument(() => {
      const appHandler = createAppSettingsNavigationListener((section) => rememberSettingsSection(section));
      document.addEventListener('fsc:navigate', appHandler);
      try {
        goToSettings('weather');
        expect(takeSettingsSection()).toBe('weather');
        rememberSettingsSection('weather');
        goToSettings();
        expect(takeSettingsSection()).toBeNull();
      } finally {
        document.removeEventListener('fsc:navigate', appHandler);
      }
    });
  });

  it('the Settings listener switches to a direct section while open, and to the handoff or General for bare settings', () => {
    withFakeDocument(() => {
      const seen: string[] = [];
      const handler = createSettingsSectionListener((section) => seen.push(section));
      document.addEventListener('fsc:navigate', handler);
      try {
        goToSettings('weather');
        expect(seen).toEqual(['weather']);
        // Shell handoff stored before the Settings page mounted is consumed by a bare event.
        rememberSettingsSection('time');
        document.dispatchEvent(new CustomEvent('fsc:navigate', { detail: 'settings' }));
        expect(seen).toEqual(['weather', 'time']);
        expect(takeSettingsSection()).toBeNull();
        goToSettings();
        expect(seen).toEqual(['weather', 'time', 'general']);
      } finally {
        document.removeEventListener('fsc:navigate', handler);
      }
    });
  });

  it('the app and Settings are wired to the shared listeners', () => {
    const app = read('src/app/App.tsx');
    expect(app).toContain('createAppSettingsNavigationListener');
    expect(app).toContain("document.addEventListener('fsc:navigate'");
    expect(app).toContain("if (env === 'settings' && !clock) return;");
    expect(app).toContain("requestEnv('settings', () => rememberSettingsSection(requested))");
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain('takeSettingsSection()');
    expect(settings).toContain('createSettingsSectionListener');
    expect(settings).toContain('SETTINGS_SECTIONS');
    const navigate = read('src/services/navigate.ts');
    expect(navigate).toContain("{ id: 'weather', label: 'Weather'");
    const utilities = read('src/utilities/Utilities.tsx');
    expect(utilities).toContain("goToSettings('weather')");
    expect(utilities).toContain('Weather settings');
  });
});

describe('Edit in Studio and clock windows (PR #6)', () => {
  it('a desktop clock window closes only after the open request is accepted, and only its own window', () => {
    const clock = read('src/clock-mode/ClockMode.tsx');
    expect(clock).not.toContain('closeClockWindow().catch');
    expect(clock).toContain('if (left === false) return;');
    const app = read('src/app/App.tsx');
    const start = app.indexOf('const asked = await openInStudio(id);');
    const close = app.indexOf('if (label) await closeClockWindow(label);', start);
    expect(start).toBeGreaterThan(-1);
    expect(close).toBeGreaterThan(start);
    const between = app.slice(start, close);
    expect(between).toContain('if (!asked)');
    expect(between).toContain('return;');
    expect(app).toContain('guardOpenDesign(editorStore.state');
    // The confirm modal must sit above the retained clock overlay.
    const css = read('src/styles/app.css');
    const modalZ = Number(css.match(/\.modal-backdrop\s*\{[^}]*z-index:\s*(\d+)/)?.[1]);
    const clockZ = Number(css.match(/\.clock-mode\s*\{[^}]*z-index:\s*(\d+)/)?.[1]);
    expect(modalZ).toBeGreaterThan(clockZ);
  });

  it('a pending design queue keeps the newest request and waits for the design store', () => {
    expect(normalizeOpenDesignRequest('design-a')).toEqual({ designId: 'design-a', seq: 0 });
    expect(normalizeOpenDesignRequest({ designId: 'design-b', seq: 2 })).toEqual({ designId: 'design-b', seq: 2 });
    expect(normalizeOpenDesignRequest({ id: 'design-c', seq: 3 })).toEqual({ designId: 'design-c', seq: 3 });
    expect(normalizeOpenDesignRequest({ designId: '  ', seq: 1 })).toBeNull();
    const queue = new PendingOpenQueue();
    expect(queue.accept({ designId: 'design-b', seq: 2 })).toBe(true);
    // An older live event arriving late cannot replace the newer request.
    expect(queue.accept({ designId: 'design-a', seq: 1 })).toBe(false);
    expect(queue.accept({ designId: 'design-b', seq: 2 })).toBe(false);
    expect(queue.peek()?.designId).toBe('design-b');
    // Not loaded yet: the request stays queued until app.designs includes it.
    expect(takeReadyOpenDesign(queue, (id) => id === 'design-a')).toBeNull();
    expect(queue.peek()?.designId).toBe('design-b');
    expect(takeReadyOpenDesign(queue, (id) => id === 'design-b')?.designId).toBe('design-b');
    expect(queue.peek()).toBeNull();
  });

  it('the startup handshake registers the listener before taking, then catches late and retried requests', async () => {
    const events: string[] = [];
    let live: ((payload: unknown) => void) | null = null;
    let stored: unknown = null;
    const cleared: Array<number | undefined> = [];
    let wake: (() => void) | null = null;
    let poll: (() => void) | null = null;
    let stopped = false;
    let ticks = 0;
    const handshake = await startPendingOpenHandshake({
      listen: async (handler) => {
        events.push('listen');
        live = handler;
        // A clock window requests a design just before the listener exists.
        stored = { designId: 'design-during-boot', seq: 1 };
        return () => {
          events.push('unlisten');
        };
      },
      take: async () => {
        events.push('take');
        const value = stored;
        stored = null;
        return value;
      },
      clear: async (seq) => {
        cleared.push(seq);
      },
      onQueueChanged: () => {
        ticks += 1;
      },
      setInterval: (fn) => {
        poll = fn;
        return () => {
          stopped = true;
        };
      },
      addWakeListener: (fn) => {
        wake = fn;
        return () => {
          stopped = true;
        };
      },
    });
    await Promise.resolve();
    await Promise.resolve();
    // The live listener was registered before the startup take ran.
    expect(events.slice(0, 2)).toEqual(['listen', 'take']);
    expect(handshake.queue.peek()).toEqual({ designId: 'design-during-boot', seq: 1 });
    expect(ticks).toBe(1);

    // A newer live request replaces the pending one and clears the shell slot for its seq.
    live!({ designId: 'design-live', seq: 2 });
    expect(cleared).toEqual([2]);
    expect(handshake.queue.peek()).toEqual({ designId: 'design-live', seq: 2 });
    expect(takeReadyOpenDesign(handshake.queue, (id) => id === 'design-live')?.designId).toBe('design-live');

    // A late older event cannot overwrite it; the shell only clears up to its seq.
    live!({ designId: 'design-stale', seq: 1 });
    expect(cleared).toEqual([2, 1]);
    expect(handshake.queue.peek()).toBeNull();

    // A request whose live emit failed is picked up by the focus/timer retry.
    live!({ designId: 'design-live', seq: 2 });
    takeReadyOpenDesign(handshake.queue, () => true);
    stored = { designId: 'design-retry', seq: 3 };
    wake!();
    await Promise.resolve();
    await Promise.resolve();
    expect(handshake.queue.peek()).toEqual({ designId: 'design-retry', seq: 3 });
    handshake.stop();
    expect(events).toContain('unlisten');
    expect(stopped).toBe(true);
  });

  it('the app wires the handshake, queue and native pending commands', () => {
    const windows = read('src-tauri/src/commands/windows.rs');
    const state = read('src-tauri/src/state.rs');
    const lib = read('src-tauri/src/lib.rs');
    expect(state).toContain('pending_open_design');
    expect(state).toContain('open_request_seq');
    expect(windows).toContain('pub fn take_pending_open_design');
    expect(windows).toContain('pub fn clear_pending_open_design');
    expect(windows).toContain('open_request_seq.fetch_add');
    expect(lib).toContain('commands::windows::take_pending_open_design');
    expect(lib).toContain('commands::windows::clear_pending_open_design');
    const desk = read('src/services/desktop.ts');
    expect(desk).toContain("invoke<unknown>('take_pending_open_design')");
    expect(desk).toContain("invoke('clear_pending_open_design', { seq: seq ?? null })");
    const app = read('src/app/App.tsx');
    expect(app).toContain('startPendingOpenHandshake');
    expect(app).toContain('takeReadyOpenDesign(pendingQueueRef.current');
    expect(app).toContain('if (app.ready) tryOpenPendingRef.current();');
    expect(app).toContain('openDesignGuarded(request.designId)');
  });
});

describe('Presets tab hook order (PR #1: React error #310)', () => {
  it('LeftPanel calls useApp once at the top and the Presets list uses that value', () => {
    const src = read('src/editor/LeftPanel.tsx');
    const calls = src.split('useApp()').length - 1;
    // LeftPanel itself, HistoryTab and ElementsTab. No call inside the BUILTIN_PRESETS.map callback.
    expect(calls).toBe(3);
    const top = src.indexOf('const app = useApp();');
    const presetMap = src.indexOf('BUILTIN_PRESETS.map');
    expect(top).toBeGreaterThan(-1);
    expect(presetMap).toBeGreaterThan(top);
    const presetChunk = src.slice(presetMap, src.indexOf('preset-row-info', presetMap));
    expect(presetChunk).not.toContain('useApp(');
    expect(presetChunk).toContain('settings={app.settings}');
  });
});

describe('Marketplace page scrolling', () => {
  it('wraps the page head and the mkt-layout in the .page scroll container', () => {
    const src = read('src/marketplace/Marketplace.tsx');
    expect(src).toContain('return (\n    <div className="page">\n      <div className="page-head">');
    expect(src).not.toContain('return (\n    <>\n      <div className="page-head">');
    const open = src.indexOf('<div className="page">');
    const layout = src.indexOf('<div className="mkt-layout">');
    const installed = src.indexOf('aria-label="Installed items"');
    expect(open).toBeGreaterThan(-1);
    expect(layout).toBeGreaterThan(open);
    expect(installed).toBeGreaterThan(layout);
    // The .page div closes after the Installed section, as the last element of the return.
    expect(src.trimEnd().endsWith('</div>\n    </div>\n  );\n}')).toBe(true);
    // Div tags stay balanced.
    expect(src.split('<div').length - 1).toBe(src.split('</div>').length - 1);
    const css = read('src/styles/app.css');
    const pageRule = css.slice(css.indexOf('.page {'), css.indexOf('}', css.indexOf('.page {')));
    expect(pageRule).toContain('overflow-y: auto');
  });
});

describe('Windows shell CSP for marketplace and weather', () => {
  const conf = JSON.parse(read('src-tauri/tauri.conf.json')) as {
    version: string;
    app: { security: { csp: string } };
  };
  const csp = conf.app.security.csp;
  const connect = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('connect-src')) ?? '';

  it('allows the GitHub catalog hosts and third-party HTTPS catalogs', () => {
    expect(connect).toContain("'self'");
    expect(connect).toContain('ipc: http://ipc.localhost');
    expect(connect).toContain('https://api.open-meteo.com');
    expect(connect).toContain('https://raw.githubusercontent.com');
    expect(connect).toContain('https://api.github.com');
    expect(connect.split(/\s+/)).toContain('https:');
  });

  it('keeps the rest of the policy tight', () => {
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(connect).not.toContain('http: ');
  });
});
