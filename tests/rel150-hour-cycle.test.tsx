import { beforeEach, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppStore, HOUR_CYCLE_ALL_MIGRATION, HOUR_CYCLE_MIGRATION } from '../src/store/appStore';
import { BUILTIN_PRESETS } from '../src/presets';
import { createDesign, createElement, defaultSettings } from '../src/schema/defaults';
import type { Design, Settings } from '../src/schema/types';
import { designOwnHourCycles, hourCycleConfigKey, inheritDesignHourCycles, ownHourCycle } from '../src/clock/hourCycle';
import { Stage } from '../src/clock/Stage';
import { ScreensaverOverlay } from '../src/components/ScreensaverOverlay';
import { AnalogClock } from '../src/clock/renderers/AnalogClock';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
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

function settingsWith(cycle: '12h' | '24h'): Settings {
  const s = defaultSettings();
  s.time.hourCycle = cycle;
  return s;
}

/** A design shaped like a pre-1.5.0 custom save: explicit 24h on every clock element. */
function oldFixedDesign(): Design {
  const d = createDesign('Old Custom');
  d.id = 'design-old-custom';
  d.origin = 'user';
  d.elements = [
    createElement('digital-clock', { hourCycle: '24h' }),
    createElement('flip-clock', { hourCycle: '24h' }),
    createElement('binary-clock', { hourCycle: '24h' }),
    createElement('word-clock', { mode: '24h' }),
    createElement('timezone-clock', { hourCycle: '24h' }),
    createElement('analog-clock', { periodIndicator: 'auto' }),
    createElement('widget', { widget: 'sun-arc', showLabel: true }),
  ];
  d.variants = [
    {
      id: 'var-night',
      name: 'Night',
      durationSec: 60,
      elements: [createElement('digital-clock', { hourCycle: '24h' })],
    },
  ];
  return d;
}

function everyClockDesign(): Design {
  const d = createDesign('Every Clock');
  d.id = 'design-every-clock';
  d.elements = [
    createElement('digital-clock', { hourCycle: 'inherit', timezone: 'UTC' }),
    createElement('flip-clock', { hourCycle: 'inherit', timezone: 'UTC' }),
    createElement('binary-clock', { hourCycle: 'inherit', timezone: 'UTC' }),
    createElement('word-clock', { mode: 'inherit', language: 'en', display: 'phrase', timezone: 'UTC' }),
    createElement('timezone-clock', { hourCycle: 'inherit', timezone: 'UTC', city: 'UTC' }),
    createElement('analog-clock', { periodIndicator: 'auto', timezone: 'UTC' }),
    createElement('widget', { widget: 'sun-arc', showLabel: true }),
  ];
  return d;
}

beforeEach(() => mem.clear());

describe('1.5.0 hour cycle regression', () => {
  it('migrates every stored non-built-in design and variant from a fixed cycle to inherit', async () => {
    // Stored 1.4.0 state: markers already contain the old install-only migration.
    mem.set(
      'fsc.state.v1',
      JSON.stringify({
        version: 1,
        designs: [oldFixedDesign()],
        settings: { time: { hourCycle: '12h' } },
        alarms: [],
        collections: [],
        favorites: [],
        migrations: ['hour-cycle-inherit-installs'],
      }),
    );
    const store = new AppStore();
    await store.init();
    const migrated = store.getDesign('design-old-custom')!;
    for (const el of migrated.elements) {
      const key = hourCycleConfigKey(el);
      if (key) expect(el.config[key], el.type).toBe('inherit');
    }
    expect(migrated.variants?.[0].elements[0].config.hourCycle).toBe('inherit');
    expect(designOwnHourCycles(migrated).count).toBe(0);
    expect(store.state.settings.time.hourCycle).toBe('12h');
    expect(store.state.migrations).toContain(HOUR_CYCLE_ALL_MIGRATION);

    // Rendering the migrated design with the global 12h setting shows 12-hour clocks everywhere.
    const html = renderToStaticMarkup(<Stage design={migrated} settings={store.state.settings} />);
    expect(html).toMatch(/fsc-ampm[^>]*>(AM|PM)</);
    expect(html).toContain('fsc-flip-period');
    expect(html).toContain('fsc-binary-period');
    expect(html).toContain('fsc-word-period');
    expect(html).toMatch(/fsc-world-time[^>]*aria-label="[^"]*(AM|PM)"/);
    // The analog dial's own AM/PM indicator is checked on its own below.
  });

  it('the analog dial shows its own AM/PM indicator in 12h and hides it in 24h', () => {
    const el = createElement('analog-clock', { periodIndicator: 'auto', timezone: 'UTC' });
    const dial12 = renderToStaticMarkup(<AnalogClock el={el} settings={settingsWith('12h')} />);
    expect(dial12).toMatch(/>\s*(AM|PM)\s*</);
    const dial24 = renderToStaticMarkup(<AnalogClock el={el} settings={settingsWith('24h')} />);
    expect(dial24).not.toMatch(/>\s*(AM|PM)\s*</);
  });

  it('writes both migration markers on a fresh install and keeps a later own format after restart', async () => {
    mem.clear();
    const first = new AppStore();
    await first.init();
    const d = createDesign('Fresh Own 24');
    d.elements = [createElement('digital-clock', { hourCycle: '24h' })];
    const saved = first.saveDesign(d, { silent: true })!;
    await first.persistNow();
    const stored = JSON.parse(mem.get('fsc.state.v1')!);
    expect(stored.migrations).toEqual(expect.arrayContaining([HOUR_CYCLE_MIGRATION, HOUR_CYCLE_ALL_MIGRATION]));
    const second = new AppStore();
    await second.init();
    expect(second.getDesign(saved.id)!.elements[0].config.hourCycle).toBe('24h');
  });

  it('a deliberate own format chosen in Studio stays, but is detected and clearly marked', () => {
    const d = clone(BUILTIN_PRESETS[0]);
    const clock = d.elements.find((el) => hourCycleConfigKey(el) === 'hourCycle')!;
    clock.config.hourCycle = '24h';
    expect(ownHourCycle(clock)).toBe('24h');
    const own = designOwnHourCycles(d);
    expect(own.count).toBe(1);
    expect(own.formats).toEqual(['24h']);

    const inherited = inheritDesignHourCycles(d);
    expect(designOwnHourCycles(inherited).count).toBe(0);
    expect(designOwnHourCycles(d).count).toBe(1); // input is not mutated

    const inspector = readFileSync(join(root, 'src', 'editor', 'Inspector.tsx'), 'utf8');
    expect(inspector).toContain('Own time format');
    expect(inspector).toContain('Use app setting');
    const studio = readFileSync(join(root, 'src', 'editor', 'DesignStudio.tsx'), 'utf8');
    expect(studio).toContain('Own time format:');
    expect(studio).toContain('useAppHourCycle');
    const library = [readFileSync(join(root, 'src', 'library', 'Library.tsx'), 'utf8'), readFileSync(join(root, 'src', 'library', 'DesignCard.tsx'), 'utf8')].join('\n');
    expect(library).toContain('Own ${ownBadge} format');
    const settings = readFileSync(join(root, 'src', 'settings', 'Settings.tsx'), 'utf8');
    expect(settings).toContain('designs use their own time format');
  });

  it('12h applies to every clock renderer, Stage previews and the screensaver when elements inherit', () => {
    const design = everyClockDesign();
    const h12 = renderToStaticMarkup(<Stage design={design} settings={settingsWith('12h')} />);
    expect(h12).toMatch(/fsc-ampm[^>]*>(AM|PM)</);
    expect(h12).toContain('fsc-flip-period');
    expect(h12).toContain('fsc-binary-period');
    expect(h12).toContain('fsc-word-period');
    expect(h12).toMatch(/fsc-world-time[^>]*aria-label="[^"]*(AM|PM)"/);
    expect(h12).toMatch(/>\s*(AM|PM)\s*</);

    const h24 = renderToStaticMarkup(<Stage design={design} settings={settingsWith('24h')} />);
    expect(h24).not.toMatch(/fsc-(ampm|flip-period|binary-period|word-period)/);

    const saver12 = renderToStaticMarkup(<ScreensaverOverlay settings={settingsWith('12h')} design={design} fullscreen onExit={() => undefined} />);
    expect(saver12).toMatch(/fsc-ampm[^>]*>(AM|PM)</);
    const saver24 = renderToStaticMarkup(<ScreensaverOverlay settings={settingsWith('24h')} design={design} fullscreen onExit={() => undefined} />);
    expect(saver24).not.toMatch(/fsc-(ampm|flip-period|binary-period|word-period)/);
  });

  it('every preview and window surface passes the live app settings to the renderer', () => {
    const canvas = readFileSync(join(root, 'src', 'editor', 'Canvas.tsx'), 'utf8');
    expect(canvas).toContain('settings={app.settings}');
    const library = [readFileSync(join(root, 'src', 'library', 'Library.tsx'), 'utf8'), readFileSync(join(root, 'src', 'library', 'DesignCard.tsx'), 'utf8')].join('\n');
    expect(library).toContain('settings={app.settings}');
    const marketplace = readFileSync(join(root, 'src', 'marketplace', 'Marketplace.tsx'), 'utf8');
    expect(marketplace).toContain('settings={app.settings}');
    const clockMode = readFileSync(join(root, 'src', 'clock-mode', 'ClockMode.tsx'), 'utf8');
    expect(clockMode).toContain('settings={settings}');
    expect(clockMode).toContain('StageSurface');
  });

  it('a design that already ran the 1.5.0 migration keeps a later explicit choice', async () => {
    const d = oldFixedDesign();
    d.elements = d.elements.map((el) => {
      const key = hourCycleConfigKey(el);
      return key ? { ...el, config: { ...el.config, [key]: 'inherit' } } : el;
    });
    if (d.variants) d.variants[0].elements[0].config.hourCycle = 'inherit';
    d.elements[0].config.hourCycle = '12h';
    mem.set(
      'fsc.state.v1',
      JSON.stringify({
        version: 1,
        designs: [d],
        settings: { time: { hourCycle: '24h' } },
        alarms: [],
        collections: [],
        favorites: [],
        migrations: ['hour-cycle-inherit-installs', HOUR_CYCLE_ALL_MIGRATION],
      }),
    );
    const store = new AppStore();
    await store.init();
    expect(store.getDesign('design-old-custom')!.elements[0].config.hourCycle).toBe('12h');
    expect(designOwnHourCycles(store.getDesign('design-old-custom')!).count).toBe(1);
  });
});
