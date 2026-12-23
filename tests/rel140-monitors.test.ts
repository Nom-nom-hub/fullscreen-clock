import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserMonitors, isDesktop, listMonitors, listVideoAssets, saveVideoAsset } from '../src/services/desktop';
import { showPerMonitorUI } from '../src/services/monitors';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('1.4.0 runtime monitors and simple single-display UI', () => {
  it('browser defaults to one real display and only adds preview slots on request', () => {
    const single = browserMonitors('', 1440, 900, 2);
    expect(single).toHaveLength(1);
    expect(single[0]).toMatchObject({ id: 0, name: 'This display', width: 2880, height: 1800, scaleFactor: 2, isPrimary: true });
    expect(single[0].virtual).toBeUndefined();

    const two = browserMonitors('?previewDisplays=2', 1440, 900, 1);
    expect(two).toHaveLength(2);
    expect(two[1]).toMatchObject({ id: 1, name: 'Studio Display 27 (preview)', width: 2560, height: 1440, x: -2560, y: 0, virtual: true, key: 'Studio_Display_27_preview-2560x1440@-2560,0' });
    expect(browserMonitors('?previewDisplays=99').length).toBe(4);
    expect(browserMonitors('?previewDisplays=0').length).toBe(1);
    expect(browserMonitors('?previewDisplays=nope').length).toBe(1);
  });

  it('shows per-monitor UI only with more than one display', () => {
    expect(showPerMonitorUI([])).toBe(false);
    expect(showPerMonitorUI(browserMonitors(''))).toBe(false);
    expect(showPerMonitorUI(browserMonitors('?previewDisplays=2'))).toBe(true);
    expect(showPerMonitorUI(browserMonitors('?previewDisplays=3'))).toBe(true);
  });

  it('listMonitors() drives the single- or multi-display UI state in the browser', async () => {
    vi.stubGlobal('window', {
      devicePixelRatio: 2,
      screen: { width: 1440, height: 900 },
      location: { search: '' },
    });
    const single = await listMonitors();
    expect(single).toHaveLength(1);
    expect(single[0]).toMatchObject({ name: 'This display', width: 2880, height: 1800, key: 'This_display-2880x1800@0,0' });
    expect(showPerMonitorUI(single)).toBe(false);

    vi.stubGlobal('window', {
      devicePixelRatio: 1,
      screen: { width: 1366, height: 768 },
      location: { search: '?previewDisplays=2' },
    });
    const two = await listMonitors();
    expect(two).toHaveLength(2);
    expect(two[1]).toMatchObject({ virtual: true, key: 'Studio_Display_27_preview-2560x1440@-2560,0' });
    expect(showPerMonitorUI(two)).toBe(true);
  });

  it('watches for display changes at runtime and reconciles assignments in the app and settings/library', () => {
    const app = read('src/app/App.tsx');
    for (const marker of ["window.addEventListener('focus', refresh)", "window.addEventListener('resize', refresh)", "document.addEventListener('visibilitychange', refresh)", 'setInterval(refresh, 3000)', 'reconcileMonitorsIntoStore(ms)', "onDesktopEvent('displays-changed'", 'monitors={monitors}', 'fsc:refresh-monitors']) {
      expect(app, `App.tsx must contain ${marker}`).toContain(marker);
    }
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain('monitors={monitors}');
    expect(settings).toContain('const monitors = monitorsProp ?? localMonitors;');
    expect(settings).toContain('monitorKey(m)');
    expect(settings).toContain('const multiDisplay = showPerMonitorUI(monitors);');
    expect(settings).toContain('{section === \'display\' ? <DisplaysManager monitors={monitors} /> : null}');
    expect(settings).toContain('{multiDisplay ? (');
    expect(settings).toContain('Saved clock windows');
    expect(settings).toContain('{multiDisplay ? (');
    expect(settings).toContain('if (!showPerMonitorUI(monitors)) return null;');
    // Default design select stays in General as the single simple picker.
    expect(settings).toContain('Default design');
    expect(settings).toContain('ariaLabel="Default design"');

    const library = [read('src/library/Library.tsx'), read('src/library/DesignCard.tsx'), read('src/library/LibraryDialogs.tsx')].join('\n');
    expect(library).toContain('const multiDisplay = showPerMonitorUI(monitors);');
    expect(library).toContain('const monitors = monitorsProp ?? localMonitors;');
    expect(library).toContain('monitorKey(m)');
    expect(library).not.toContain('assignments[String(m.id)]');
    expect(library).toContain('{multiDisplay ? (');
    expect(library).toContain('aria-label={`Display assignment for ${d.name}`}');
    expect(library).toContain('onOpenDisplay={openDisplayDialog}');
    expect(library).not.toContain('virtual displays 2 and 3');
    // At narrow widths the left shelf toggle must win over the wrapper's inline display: contents,
    // so the Inspector (with the new video controls) can be reached at 390 px.
    const editorCss = read('src/styles/editor.css');
    expect(editorCss).toMatch(/\.panel-left\.is-collapsed \{\s*\/\*[\s\S]*?\*\/\s*display: none !important;/);
  });

  it('asset wrappers degrade safely in the browser', async () => {
    expect(isDesktop()).toBe(false);
    await expect(saveVideoAsset('clip.mp4', 'AAAA')).rejects.toThrow('Windows app');
    expect(await listVideoAssets()).toEqual([]);
  });
});
