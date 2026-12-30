import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDesign, createElement, defaultSettings, DEFAULT_SHORTCUTS } from '../src/schema/defaults';
import { applyDesignRemap } from '../src/services/dedupe';
import { reconcileDisplaySetup, keepFallbackSetup } from '../src/services/displays';
import { displayFingerprint, clockWindowMatchesMonitor, type MonitorLike } from '../src/services/monitors';
import { fetchWeather, formatWeatherSummary, formatWeatherTemperature, weatherTemperature } from '../src/services/weather';
import { WeatherView } from '../src/clock/elements/UtilityViews';
import { Help } from '../src/help/Help';
import { validateDesign } from '../src/schema/validate';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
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

const LEFT: MonitorLike = { id: 0, name: 'Dell U2723QE', width: 3840, height: 2160, scaleFactor: 1.5, isPrimary: false, x: -3840, y: 0 };
const RIGHT: MonitorLike = { id: 1, name: 'LG UltraFine', width: 2560, height: 1440, scaleFactor: 1, isPrimary: true, x: 0, y: 0 };
const LEFT_KEY = displayFingerprint(LEFT);
const RIGHT_KEY = displayFingerprint(RIGHT);

function reconcile(monitors: MonitorLike[], extra: Partial<Parameters<typeof reconcileDisplaySetup>[0]> = {}) {
  return reconcileDisplaySetup({
    designIds: ['d1', 'd2', 'd3'],
    playlistIds: ['p1'],
    defaultDesignId: 'd2',
    designNames: { d1: 'Left design', d2: 'Default design', d3: 'Third design' },
    now: '2026-12-30T10:00:00.000Z',
    ...extra,
    monitors,
  });
}

describe('1.14.0 weather unit switch', () => {
  beforeEach(() => mem.clear());
  afterEach(() => {
    delete (globalThis as { fetch?: unknown }).fetch;
  });

  it('converts Celsius readings to the chosen unit', () => {
    expect(weatherTemperature(0, 'metric')).toBe(0);
    expect(weatherTemperature(0, 'imperial')).toBe(32);
    expect(weatherTemperature(20, 'imperial')).toBe(68);
    expect(weatherTemperature(-40, 'metric')).toBe(-40);
    expect(weatherTemperature(-40, 'imperial')).toBe(-40);
    expect(formatWeatherTemperature(21, 'metric')).toBe('21°');
    expect(formatWeatherTemperature(21, 'imperial')).toBe('70°');
    expect(formatWeatherSummary({ tempC: 20, label: 'Clear' }, 'imperial')).toBe('68°F · Clear');
    expect(formatWeatherSummary({ tempC: 20, label: 'Clear' }, 'metric')).toBe('20°C · Clear');
  });

  it('fetches the reading and formats it with the chosen unit', async () => {
    (globalThis as { fetch: unknown }).fetch = async () => ({
      ok: true,
      json: async () => ({ current: { temperature_2m: 10, weather_code: 0 } }),
    });
    const data = await fetchWeather(51.5, -0.12);
    expect(data?.tempC).toBe(10);
    expect(formatWeatherTemperature(data!.tempC, 'metric')).toBe('10°');
    expect(formatWeatherTemperature(data!.tempC, 'imperial')).toBe('50°');
    expect(formatWeatherSummary(data!, 'imperial')).toBe('50°F · Clear');
  });

  it('weather element follows the app setting and ignores a per-element unit', () => {
    mem.set('fsc.weather.cache.v1', JSON.stringify({
      tempC: 20,
      code: 0,
      label: 'Clear',
      icon: '☀',
      fetchedAt: Date.now(),
      offline: false,
    }));
    const el = createElement('weather');
    el.config = { ...el.config, units: 'metric' };
    const metric = defaultSettings();
    metric.weather.enabled = true;
    metric.weather.units = 'metric';
    const imperial = defaultSettings();
    imperial.weather.enabled = true;
    imperial.weather.units = 'imperial';
    const metricHtml = renderToStaticMarkup(<WeatherView el={el} settings={metric} />);
    const imperialHtml = renderToStaticMarkup(<WeatherView el={el} settings={imperial} />);
    expect(metricHtml).toContain('20°');
    expect(imperialHtml).toContain('68°');
    expect(imperialHtml).not.toContain('20°');

    // A preset or saved design that carries its own units value cannot override the app setting.
    const preset = createDesign('Weather preset');
    preset.elements = [{ ...el, config: { ...el.config, units: 'metric' } }];
    const html = renderToStaticMarkup(<WeatherView el={preset.elements[0]} settings={imperial} />);
    expect(html).toContain('68°');
  });

  it('weather element has no per-element unit field and defaults to the app unit', () => {
    const el = createElement('weather');
    expect(el.config.units).toBe('auto');
    const registry = readFileSync(join(root, 'src/elements/registry.ts'), 'utf8');
    expect(registry).not.toMatch(/key:\s*'units'[\s\S]{0,200}value:\s*'imperial'/);
  });

  it('Settings ties every Weather element to the one unit select', () => {
    const settings = readFileSync(join(root, 'src/settings/Settings.tsx'), 'utf8');
    expect(settings).toContain('All Weather elements use this unit, including presets and saved designs.');
    expect(settings).toContain("weather: { ...s.weather, units: v as 'metric' | 'imperial' }");
  });
});

describe('1.14.0 Help page and Clock Mode switching', () => {
  it('Help page has plain sections for design, fullscreen, displays, playlists and backups', () => {
    const html = renderToStaticMarkup(<Help />);
    for (const title of ['Build a design', 'Go fullscreen', 'Use displays', 'Playlists', 'Backups and restore', 'Keys and settings']) {
      expect(html).toContain(title);
    }
    expect(html).toContain('Ctrl+Right');
    expect(html).toContain('Press Esc to leave Clock Mode');
  });

  it('Help is reachable from the sidebar and the ? key', () => {
    const app = readFileSync(join(root, 'src/app/App.tsx'), 'utf8');
    expect(app).toMatch(/env === 'help'[\s\S]{0,150}<Help \/>/);
    expect(app).toContain("requestEnv('help')");
    expect(app).toContain("e.key === '?' || (e.key === '/' && e.shiftKey)");
    expect(app).toContain('el.isContentEditable');
  });

  it('next and previous design shortcuts are listed and handled in Clock Mode', () => {
    const next = DEFAULT_SHORTCUTS.find((s) => s.id === 'next-design');
    const prev = DEFAULT_SHORTCUTS.find((s) => s.id === 'prev-design');
    expect(next).toMatchObject({ accel: 'Mod+ArrowRight', scope: 'clock' });
    expect(prev).toMatchObject({ accel: 'Mod+ArrowLeft', scope: 'clock' });
    const clock = readFileSync(join(root, 'src/clock-mode/ClockMode.tsx'), 'utf8');
    expect(clock).toContain("matchesAccel(e, accel('next-design'))");
    expect(clock).toContain("matchesAccel(e, accel('prev-design'))");
    expect(clock).toContain('stepDesign(1)');
    expect(clock).toContain('stepDesign(-1)');
    const settings = readFileSync(join(root, 'src/settings/Settings.tsx'), 'utf8');
    expect(settings).toContain("sc.scope === 'clock' ? 'Clock Mode'");
  });
});

describe('1.14.0 old-finding regressions', () => {
  it('temporary fallback assignment is removed when the missing display returns', () => {
    const first = reconcile([{ ...RIGHT, id: 0 }], { assignments: { [LEFT_KEY]: 'd1' }, defaultDesignId: 'd3' });
    expect(first.assignments[RIGHT_KEY]).toBe('d3');
    expect(first.parked[LEFT_KEY]).toBe('design:d1');
    const second = reconcile([{ ...LEFT, id: 0 }, { ...RIGHT, id: 1 }], first);
    expect(second.assignments[LEFT_KEY]).toBe('d1');
    expect(second.assignments[RIGHT_KEY]).toBeUndefined();
    expect(second.parked[LEFT_KEY]).toBeUndefined();
    expect(second.fallbackNotice).toBeNull();
  });

  it('an accepted fallback keeps primary assignment and forgets the missing display setup', () => {
    const first = reconcile([{ ...RIGHT, id: 0 }], { assignments: { [LEFT_KEY]: 'd1' }, defaultDesignId: 'd3' });
    const accepted = keepFallbackSetup([{ ...RIGHT, id: 0 }], { ...defaultSettings().monitors, ...first });
    expect(accepted.fallbackAck).toBe(first.fallbackNotice?.id);
    const second = reconcile([{ ...LEFT, id: 0 }, { ...RIGHT, id: 1 }], { ...first, ...accepted });
    expect(second.assignments[LEFT_KEY]).toBeUndefined();
    expect(second.assignments[RIGHT_KEY]).toBe('d3');
  });

  it('a playlist wins when it resolves to the same display as a design assignment', () => {
    const res = reconcile([{ ...LEFT, id: 0 }, { ...RIGHT, id: 1 }], {
      assignments: { [LEFT_KEY]: 'd2', '0': 'd2' },
      playlists: { '0': 'p1' },
    });
    expect(res.playlists[LEFT_KEY]).toBe('p1');
    expect(res.assignments[LEFT_KEY]).toBeUndefined();
    expect(res.placed.find((p) => p.displayKey === LEFT_KEY)?.playlistId).toBe('p1');
  });

  it('design dedupe remaps parked display targets too', () => {
    const settings = defaultSettings();
    settings.monitors.parked = { [LEFT_KEY]: 'design:old', [RIGHT_KEY]: 'playlist:p1' };
    const out = applyDesignRemap(new Map([['old', 'new']]), {
      settings,
      favorites: [],
      collections: [],
      history: [],
    });
    expect(out.settings.monitors.parked?.[LEFT_KEY]).toBe('design:new');
    expect(out.settings.monitors.parked?.[RIGHT_KEY]).toBe('playlist:p1');
  });

  it('open clock windows match their recorded display identity before the old slot', () => {
    expect(clockWindowMatchesMonitor({ monitorId: 9, displayKey: LEFT_KEY }, LEFT)).toBe(true);
    expect(clockWindowMatchesMonitor({ monitorId: 0, displayKey: LEFT_KEY }, RIGHT)).toBe(false);
    expect(clockWindowMatchesMonitor({ monitorId: 1, displayKey: 'monitor-1' }, RIGHT)).toBe(true);
    expect(clockWindowMatchesMonitor({ monitorId: 0 }, RIGHT)).toBe(false);
  });

  it('saved clock windows trim whitespace in image URLs', () => {
    const d = createDesign('Trim');
    d.canvas.background.type = 'image';
    d.canvas.background.image.src = '  https://example.com/a.png  ';
    const clean = validateDesign(d).design;
    expect(clean!.canvas.background.image.src).toBe('https://example.com/a.png');
  });

  it('Rust placement keeps identity follow, primary fallback and orphan overlap guard', () => {
    const rust = readFileSync(join(root, 'src-tauri/src/commands/windows.rs'), 'utf8');
    expect(rust).toContain('resolve_display_index');
    expect(rust).toContain('occupied.contains(&idx)');
    expect(rust).toContain('let _ = window.close();');
    expect(rust).toContain('fn missing_identity_falls_back_to_primary_not_old_slot()');
    const lib = readFileSync(join(root, 'src-tauri/src/lib.rs'), 'utf8');
    expect(lib).not.toContain('if !now.is_empty() && now != last');
  });

  it('lazy clock fallback can exit with Esc, and imports guard video writes', () => {
    const loading = readFileSync(join(root, 'src/components/ClockLoading.tsx'), 'utf8');
    expect(loading).toContain("e.key !== 'Escape'");
    expect(loading).toContain("document.addEventListener('fullscreenchange'");
    const app = readFileSync(join(root, 'src/app/App.tsx'), 'utf8');
    expect(app).toContain('<ClockLoading onExit={exitClock} />');
    expect(app).not.toContain('<Suspense fallback={null}>');

    const video = readFileSync(join(root, 'src/services/videoBackground.ts'), 'utf8');
    const importBlock = video.slice(video.indexOf('export async function importVideoFile'));
    expect(importBlock).toContain('markActiveImport()');
    expect(importBlock).toContain('markPendingGuard(saved.id)');
    expect(importBlock).toContain('markPendingGuard(id)');

    const css = readFileSync(join(root, 'src/styles/app.css'), 'utf8');
    expect(css).not.toContain("[data-theme='dark'] .btn-danger:hover");
    expect(css).toContain('.help-grid');
  });

  it('monitor refresh does not persist a synthetic fallback and reconciles every refresh', () => {
    const app = readFileSync(join(root, 'src/app/App.tsx'), 'utf8');
    expect(app).toContain('ms.every((m) => m.fallback)');
    expect(app).toContain('reconcileMonitorsIntoStore(ms)');
    expect(app).toContain('seq !== monitorRefreshSeqRef.current');
    expect(app).toContain('reconcileOnChange !== false');
  });
});
