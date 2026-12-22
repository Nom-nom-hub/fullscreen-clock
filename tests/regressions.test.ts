import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goToSettings, isSettingsNavigate, rememberSettingsSection, settingsSectionFromDetail, takeSettingsSection } from '../src/services/navigate';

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
  it('goToSettings dispatches fsc:navigate with settings and stores the section', () => {
    withFakeDocument((seen) => {
      const got: unknown[] = [];
      const listener = (e: Event) => got.push((e as CustomEvent<string>).detail);
      document.addEventListener('fsc:navigate', listener);
      try {
        goToSettings('weather');
        expect(seen).toEqual(['settings:weather']);
        expect(got).toEqual(['settings:weather']);
        expect(settingsSectionFromDetail('settings:weather')).toBe('weather');
        expect(isSettingsNavigate('settings:weather')).toBe(true);
        expect(takeSettingsSection()).toBe('weather');
        // The handoff is consumed once.
        expect(takeSettingsSection()).toBeNull();
      } finally {
        document.removeEventListener('fsc:navigate', listener);
      }
    });
  });

  it('goToSettings without a section clears a stale section request', () => {
    withFakeDocument(() => {
      goToSettings('weather');
      goToSettings();
      expect(takeSettingsSection()).toBeNull();
    });
  });

  it('the app listens for fsc:navigate and Settings opens the requested section', () => {
    const app = read('src/app/App.tsx');
    expect(app).toContain("document.addEventListener('fsc:navigate'");
    expect(app).toContain("requestEnv('settings')");
    expect(app).toContain('rememberSettingsSection(requested)');
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain('takeSettingsSection()');
    expect(settings).toContain('settingsSectionFromDetail(detail)');
    expect(settings).toContain("{ id: 'weather', label: 'Weather'");
    const utilities = read('src/utilities/Utilities.tsx');
    expect(utilities).toContain("goToSettings('weather')");
    expect(utilities).toContain('Weather settings');
  });

  it('a direct settings:<section> event carries the requested section and lets Settings consume it', () => {
    withFakeDocument(() => {
      rememberSettingsSection(settingsSectionFromDetail('settings:weather'));
      expect(takeSettingsSection()).toBe('weather');
      // Re-entering Settings after the handoff never opens a stale section.
      expect(takeSettingsSection()).toBeNull();
      expect(isSettingsNavigate('settings')).toBe(true);
      expect(isSettingsNavigate('library')).toBe(false);
    });
  });
});

describe('Edit in Studio and clock windows (PR #6)', () => {
  it('a desktop clock window asks the main window before closing only its own window', () => {
    const clock = read('src/clock-mode/ClockMode.tsx');
    expect(clock).not.toContain('closeClockWindow().catch');
    expect(clock).toContain('if (left === false) return;');
    const app = read('src/app/App.tsx');
    const openBlock = app.slice(app.indexOf('const asked = await openInStudio(id);'), app.indexOf('if (label) await closeClockWindow(label);'));
    expect(openBlock.length).toBeGreaterThan(0);
    expect(app).toContain('const asked = await openInStudio(id);');
    expect(app).toContain('if (label) await closeClockWindow(label);');
    // The labelled close happens after the request is sent.
    expect(app.indexOf('const asked = await openInStudio(id);')).toBeLessThan(app.indexOf('if (label) await closeClockWindow(label);'));
  });

  it('requests survive a loading main window and pending designs', () => {
    const windows = read('src-tauri/src/commands/windows.rs');
    const state = read('src-tauri/src/state.rs');
    const lib = read('src-tauri/src/lib.rs');
    expect(state).toContain('pending_open_design');
    expect(windows).toContain('pub fn take_pending_open_design');
    expect(windows).toContain('pub fn clear_pending_open_design');
    expect(lib).toContain('commands::windows::take_pending_open_design');
    expect(lib).toContain('commands::windows::clear_pending_open_design');
    const desk = read('src/services/desktop.ts');
    expect(desk).toContain("invoke<string | null>('take_pending_open_design')");
    const app = read('src/app/App.tsx');
    expect(app).toContain('pendingOpenRef');
    expect(app).toContain('takePendingOpenDesign()');
    expect(app).toContain('clearPendingOpenDesign()');
    expect(app).toContain('if (!appStore.getDesign(id)) return;');
    expect(app).toContain('if (app.ready) tryOpenPendingRef.current();');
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
