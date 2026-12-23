import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppStore } from '../src/store/appStore';
import { validateDesign } from '../src/schema/validate';
import { BUILTIN_PRESETS } from '../src/presets';
import { applyDesignRemap, dedupeDesigns } from '../src/services/dedupe';
import { readFileSync } from 'node:fs';
import { PREVIEW_RETRY_MS, clearPreviews, getPreview, requestPreview, sanitizePreviewDesign, sanitizePreviewPackage } from '../src/marketplace/previews';
import { warmPreviewCache } from '../src/marketplace/warm';
import type { MarketplaceCatalogItem, MarketplaceSource } from '../src/schema/types';
import {
  OFFICIAL_CATALOG_URL,
  emptyMarketplaceData,
  isItemInstalled,
  mergeCatalog,
  normalizeSourceUrl,
  parseCatalog,
  parsePackage,
  relativeTime,
  resolveItemUrl,
  sanitizeMarketplaceData,
  sourceIdForUrl,
} from '../src/services/marketplace';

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

function sampleDesign(id: string, name: string): Record<string, unknown> {
  const base = BUILTIN_PRESETS.find((p) => p.id === 'preset-minimal') ?? BUILTIN_PRESETS[0];
  return { ...clone(base), id, name, origin: 'imported', presetKey: undefined };
}

const VALID_GLSL = `void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  gl_FragColor = vec4(mix(u_c1, u_c2, uv.x), 1.0);
}`;

const CATALOG = {
  schemaVersion: 1,
  name: 'Fullscreen Clock Official Marketplace',
  description: 'Test catalog',
  generatedAt: '2026-12-22T00:00:00.000Z',
  items: [
    { id: 'aurora-bokeh', kind: 'design', name: 'Aurora Bokeh', version: '1.0.0', author: 'fsc', description: 'Soft aurora lights', tags: ['dark', 'aurora'], license: 'MIT', path: 'submissions/designs/aurora-bokeh.json', updatedAt: '2026-12-22T00:00:00.000Z' },
    { id: 'neon-pack', kind: 'plugin', name: 'Neon Pack', version: '1.0.0', author: 'fsc', description: 'Shader + component', tags: ['neon'], license: 'MIT', path: 'submissions/plugins/neon-pack.json', updatedAt: '2026-12-22T00:00:00.000Z' },
    { id: '../evil', kind: 'design', name: 'Bad', version: '1.0.0', author: 'x', description: '', tags: [], license: 'MIT', path: 'x.json', updatedAt: '' },
    { id: 'escape-path', kind: 'design', name: 'Bad2', version: '1.0.0', author: 'x', description: '', tags: [], license: 'MIT', path: '../secret.json', updatedAt: '' },
  ],
};

const PACKAGES: Record<string, unknown> = {
  'https://raw.githubusercontent.com/Nom-nom-hub/fullscreen-clock/main/marketplace/submissions/designs/aurora-bokeh.json': {
    kind: 'design',
    id: 'aurora-bokeh',
    name: 'Aurora Bokeh',
    version: '1.0.0',
    author: 'fsc',
    description: 'Soft aurora lights',
    license: 'MIT',
    design: sampleDesign('design-aurora', 'Aurora Bokeh'),
  },
  'https://raw.githubusercontent.com/Nom-nom-hub/fullscreen-clock/main/marketplace/submissions/plugins/neon-pack.json': {
    kind: 'plugin',
    id: 'neon-pack',
    name: 'Neon Pack',
    version: '1.0.0',
    author: 'fsc',
    description: 'Shader + component',
    license: 'MIT',
    designs: [sampleDesign('design-neon', 'Neon Grid')],
    shaders: [
      { id: 'neon-grid', name: 'Neon Grid', glsl: VALID_GLSL },
      { id: 'bad-shader', name: 'Bad', glsl: 'void main(){ while(true){} gl_FragColor = vec4(1.0); }' },
    ],
    components: [
      { id: 'cmp-neon', name: 'Neon Lockup', width: 400, height: 120, elements: [{ ...clone(BUILTIN_PRESETS[0].elements[0]), position: { x: 200, y: 60 }, z: 1 }] },
    ],
  },
};

function mockFetch(handlers: Record<string, unknown | 'fail'>) {
  const fn = vi.fn(async (input: unknown) => {
    const url = String(input);
    const hit = Object.keys(handlers).find((k) => url === k || url.startsWith(k));
    if (hit === undefined || handlers[hit] === 'fail') {
      return { ok: false, status: 500, text: async () => 'error' } as unknown as Response;
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(handlers[hit]) } as unknown as Response;
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

const BASE = 'https://raw.githubusercontent.com/Nom-nom-hub/fullscreen-clock/main/marketplace/';

function defaultHandlers(): Record<string, unknown | 'fail'> {
  return { [OFFICIAL_CATALOG_URL]: CATALOG, ...PACKAGES };
}

beforeEach(() => {
  mem.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('marketplace pure helpers', () => {
  it('normalizes owner/repo, GitHub URLs and direct catalog URLs', () => {
    expect(normalizeSourceUrl('me/my-market')).toBe('https://raw.githubusercontent.com/me/my-market/main/marketplace/catalog.json');
    expect(normalizeSourceUrl('https://github.com/me/my-market')).toBe('https://raw.githubusercontent.com/me/my-market/main/marketplace/catalog.json');
    expect(normalizeSourceUrl('https://github.com/me/my-market.git/')).toBe('https://raw.githubusercontent.com/me/my-market/main/marketplace/catalog.json');
    expect(normalizeSourceUrl('https://example.com/custom/catalog.json')).toBe('https://example.com/custom/catalog.json');
    expect(normalizeSourceUrl('http://example.com/catalog.json')).toBeNull();
    expect(normalizeSourceUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeSourceUrl('https://github.com/only-owner')).toBeNull();
    expect(normalizeSourceUrl('not a url')).toBeNull();
    expect(normalizeSourceUrl('')).toBeNull();
    expect(normalizeSourceUrl('ftp://example.com/catalog.json')).toBeNull();
  });

  it('derives a stable source id', () => {
    const a = sourceIdForUrl('https://example.com/catalog.json');
    const b = sourceIdForUrl('https://example.com/catalog.json');
    const c = sourceIdForUrl('https://example.com/other.json');
    expect(a).toMatch(/^src-[0-9a-f]{8}$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('resolves item paths only to HTTPS targets', () => {
    expect(resolveItemUrl(OFFICIAL_CATALOG_URL, 'submissions/designs/a.json')).toBe(`${BASE}submissions/designs/a.json`);
    expect(resolveItemUrl(OFFICIAL_CATALOG_URL, 'http://evil.example/x.json')).toBeNull();
    expect(resolveItemUrl('http://example.com/catalog.json', 'a.json')).toBeNull();
    expect(resolveItemUrl('not a url', 'a.json')).toBeNull();
  });

  it('parses a catalog and drops invalid items', () => {
    const catalog = parseCatalog(CATALOG)!;
    expect(catalog.schemaVersion).toBe(1);
    expect(catalog.items.map((i) => i.id)).toEqual(['aurora-bokeh', 'neon-pack']);
    expect(parseCatalog({ schemaVersion: 2, items: [] })).toBeNull();
    expect(parseCatalog({ schemaVersion: 1, items: 'nope' })).toBeNull();
    expect(parseCatalog(null)).toBeNull();
    expect(parseCatalog({ schemaVersion: 1, items: [...CATALOG.items, { id: 'abs-path', kind: 'design', path: '/etc/passwd.json', name: 'x' }] })!.items.map((i) => i.id)).not.toContain('abs-path');
    expect(parseCatalog({ schemaVersion: 1, items: [{ id: 'bad-kind', kind: 'theme', path: 'a.json' }] })!.items).toHaveLength(0);
  });

  it('parses packages and drops invalid shaders and components', () => {
    const designPkg = parsePackage(PACKAGES[`${BASE}submissions/designs/aurora-bokeh.json`]);
    expect(designPkg?.kind).toBe('design');
    const pluginPkg = parsePackage(PACKAGES[`${BASE}submissions/plugins/neon-pack.json`])!;
    expect(pluginPkg.kind).toBe('plugin');
    if (pluginPkg.kind === 'plugin') {
      expect(pluginPkg.shaders).toHaveLength(1);
      expect(pluginPkg.shaders![0].id).toBe('neon-grid');
      expect(pluginPkg.designs).toHaveLength(1);
      expect(pluginPkg.components).toHaveLength(1);
    }
    expect(parsePackage({ kind: 'design', id: 'x', name: 'X' })).toBeNull();
    expect(parsePackage({ kind: 'theme', id: 'abc', name: 'X' })).toBeNull();
    expect(parsePackage({ kind: 'plugin', id: 'Bad Id', name: 'X' })).toBeNull();
  });

  it('merges catalogs with the official source first and keeps item order', () => {
    const data = emptyMarketplaceData();
    const third = { id: 'src-aaaa', name: 'Third', url: 'https://example.com/catalog.json', official: false, addedAt: '' };
    const sources = [third, ...data.sources];
    const catalogs = {
      [third.id]: { fetchedAt: 1, catalog: { schemaVersion: 1 as const, name: 'T', description: '', generatedAt: '', items: [{ id: 'third-one', kind: 'design' as const, name: 'Third One', version: '1.0.0', author: 'x', description: '', tags: [], license: 'MIT', path: 'a.json', updatedAt: '' }] } },
      official: { fetchedAt: 1, catalog: parseCatalog(CATALOG)! },
    };
    const merged = mergeCatalog(catalogs, sources);
    expect(merged.map((e) => `${e.sourceId}:${e.item.id}`)).toEqual(['official:aurora-bokeh', 'official:neon-pack', 'src-aaaa:third-one']);
  });

  it('sanitizes persisted marketplace data and restores the official source', () => {
    const empty = sanitizeMarketplaceData(null);
    expect(empty.sources.map((s) => s.id)).toEqual(['official']);
    expect(empty.sources[0].official).toBe(true);
    const weird = sanitizeMarketplaceData({
      sources: [{ id: 'evil', name: 'Evil', url: 'http://insecure.example/catalog.json' }, { id: 'ok', name: 'Mine', url: 'https://example.com/catalog.json' }],
      installed: [{ installId: 'm1', catalogId: 'aurora-bokeh', sourceId: 'ok', kind: 'design', name: 'A', version: '1.0.0', installedAt: '', designIds: ['d1'], componentIds: [], shaderIds: [] }, { bad: true }],
      shaders: [{ id: 'good', name: 'Good', glsl: VALID_GLSL }, { id: 'bad', name: 'Bad', glsl: '#version 300' }],
      catalogs: { official: { fetchedAt: 123, catalog: CATALOG }, 'src-missing': { fetchedAt: 1, catalog: CATALOG } },
    });
    expect(weird.sources.map((s) => s.id)).toContain('official');
    expect(weird.sources.some((s) => s.name === 'Evil')).toBe(false);
    expect(weird.installed).toHaveLength(1);
    expect(weird.shaders.map((s) => s.id)).toEqual(['good']);
    expect(Object.keys(weird.catalogs)).toEqual(['official']);
    expect(weird.catalogs.official.catalog.items).toHaveLength(2);
  });

  it('formats relative time', () => {
    expect(relativeTime(0)).toBe('never');
    expect(relativeTime(1000, 1000 + 10_000)).toBe('just now');
    expect(relativeTime(0, 5 * 60_000)).toBe('never');
    expect(relativeTime(1000, 1000 + 5 * 60_000)).toBe('5 min ago');
    expect(relativeTime(0 + 1, 1 + 2 * 3600_000)).toBe('2 h ago');
    expect(relativeTime(1, 1 + 2 * 86400_000)).toBe('2 days ago');
    expect(isItemInstalled(emptyMarketplaceData(), 'official', 'x')).toBe(false);
  });
});

describe('marketplace store flows', () => {
  it('boots with the official source and no catalog cache', async () => {
    const s = new AppStore();
    await s.init();
    expect(s.state.marketplace.sources).toHaveLength(1);
    expect(s.state.marketplace.sources[0].id).toBe('official');
    expect(s.state.marketplace.sources[0].url).toBe(OFFICIAL_CATALOG_URL);
    expect(s.state.marketplace.catalogs).toEqual({});
    expect(s.state.components).toEqual([]);
  });

  it('syncs the catalog, caches it in persisted state, and keeps the cache when a later sync fails', async () => {
    mockFetch(defaultHandlers());
    const s = new AppStore();
    await s.init();
    const res = await s.syncMarketplace(true);
    expect(res).toEqual({ updated: 1, errors: [] });
    expect(s.state.marketplace.catalogs.official.catalog.items).toHaveLength(2);
    expect(s.isMarketplaceItemInstalled('official', 'aurora-bokeh')).toBe(false);
    await s.persistNow();
    const saved = JSON.parse(mem.get('fsc.state.v1')!);
    expect(saved.marketplace.catalogs.official.catalog.items).toHaveLength(2);

    // A fresh store restores the cached catalog.
    const s2 = new AppStore();
    await s2.init();
    expect(s2.state.marketplace.catalogs.official.catalog.items).toHaveLength(2);

    // Offline sync: error recorded, cache stays.
    mockFetch({});
    const res2 = await s2.syncMarketplace(true);
    expect(res2.updated).toBe(0);
    expect(res2.errors.length).toBe(1);
    expect(s2.state.marketplace.catalogs.official.catalog.items).toHaveLength(2);
  });

  it('does not refetch within the throttle window unless forced', async () => {
    const fn = mockFetch(defaultHandlers());
    const s = new AppStore();
    await s.init();
    await s.syncMarketplace(true);
    expect(fn).toHaveBeenCalledTimes(1);
    await s.syncMarketplace(false);
    expect(fn).toHaveBeenCalledTimes(1);
    await s.syncMarketplace(true);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('adds and removes third-party sources', async () => {
    const s = new AppStore();
    await s.init();
    const src = s.addMarketplaceSource('me/my-market', 'My Market')!;
    expect(src.official).toBe(false);
    expect(src.url).toBe('https://raw.githubusercontent.com/me/my-market/main/marketplace/catalog.json');
    expect(src.name).toBe('My Market');
    expect(s.addMarketplaceSource('me/my-market')).toBe(src);
    expect(s.state.marketplace.sources).toHaveLength(2);
    expect(s.addMarketplaceSource('http://bad.example/catalog.json')).toBeNull();
    expect(s.addMarketplaceSource('ftp://bad')).toBeNull();
    expect(s.removeMarketplaceSource('official')).toBe(false);
    expect(s.removeMarketplaceSource(src.id)).toBe(true);
    expect(s.state.marketplace.sources.map((x) => x.id)).toEqual(['official']);
  });

  it('installs and uninstalls a design package', async () => {
    mockFetch(defaultHandlers());
    const s = new AppStore();
    await s.init();
    await s.syncMarketplace(true);
    const before = s.state.designs.length;
    const res = await s.installMarketplaceItem('official', 'aurora-bokeh');
    expect(res.ok).toBe(true);
    expect(s.state.designs).toHaveLength(before + 1);
    const installed = s.state.designs.find((d) => d.name === 'Aurora Bokeh' && d.origin === 'imported')!;
    expect(installed).toBeTruthy();
    expect(s.state.marketplace.installed).toHaveLength(1);
    expect(s.state.marketplace.installed[0].designIds).toEqual([installed.id]);
    expect(s.isMarketplaceItemInstalled('official', 'aurora-bokeh')).toBe(true);

    await s.persistNow();
    const raw = JSON.parse(mem.get('fsc.state.v1')!);
    expect(raw.designs.some((d: { id: string }) => d.id === installed.id)).toBe(true);
    expect(raw.marketplace.installed).toHaveLength(1);

    // Uninstall removes the imported design and the record.
    const installId = s.state.marketplace.installed[0].installId;
    expect(s.uninstallMarketplaceItem(installId)).toBe(true);
    expect(s.state.designs).toHaveLength(before);
    expect(s.state.marketplace.installed).toHaveLength(0);
    expect(s.uninstallMarketplaceItem(installId)).toBe(false);
  });

  it('installs and uninstalls a plugin with designs, components and shaders', async () => {
    mockFetch(defaultHandlers());
    const s = new AppStore();
    await s.init();
    await s.syncMarketplace(true);
    const res = await s.installMarketplaceItem('official', 'neon-pack');
    expect(res.ok).toBe(true);
    const rec = s.state.marketplace.installed[0];
    expect(rec.kind).toBe('plugin');
    expect(rec.designIds).toHaveLength(1);
    expect(rec.componentIds).toHaveLength(1);
    expect(rec.shaderIds).toEqual(['neon-grid']);
    expect(s.state.designs.some((d) => d.name === 'Neon Grid' && d.origin === 'imported')).toBe(true);
    const comp = s.getComponent(rec.componentIds[0])!;
    expect(comp.source).toBe('plugin');
    expect(comp.pluginId).toBe('neon-pack');
    expect(s.state.marketplace.shaders.map((x) => x.id)).toEqual(['neon-grid']);

    // Reload restores components, shaders and the install record.
    await s.persistNow();
    const s2 = new AppStore();
    await s2.init();
    expect(s2.state.components).toHaveLength(1);
    expect(s2.state.marketplace.shaders).toHaveLength(1);
    expect(s2.state.marketplace.installed).toHaveLength(1);

    // Uninstall removes all three kinds of contribution.
    const installId = s2.state.marketplace.installed[0].installId;
    expect(s2.uninstallMarketplaceItem(installId)).toBe(true);
    expect(s2.state.components).toHaveLength(0);
    expect(s2.state.marketplace.shaders).toHaveLength(0);
    expect(s2.state.designs.some((d) => d.name === 'Neon Grid')).toBe(false);
  });

  it('replaces an older install of the same item instead of duplicating it', async () => {
    const handlers = defaultHandlers();
    mockFetch(handlers);
    const s = new AppStore();
    await s.init();
    await s.syncMarketplace(true);
    expect((await s.installMarketplaceItem('official', 'aurora-bokeh')).ok).toBe(true);
    const firstInstall = s.state.marketplace.installed[0].installId;
    const countAfterFirst = s.state.designs.length;
    expect((await s.installMarketplaceItem('official', 'aurora-bokeh')).ok).toBe(true);
    expect(s.state.marketplace.installed).toHaveLength(1);
    expect(s.state.marketplace.installed[0].installId).not.toBe(firstInstall);
    expect(s.state.designs).toHaveLength(countAfterFirst);
    expect(s.state.designs.filter((d) => d.name === 'Aurora Bokeh')).toHaveLength(1);
  });

  it('reports a failed install when the package cannot be downloaded', async () => {
    const handlers = defaultHandlers();
    handlers[`${BASE}submissions/designs/aurora-bokeh.json`] = 'fail';
    mockFetch(handlers);
    const s = new AppStore();
    await s.init();
    await s.syncMarketplace(true);
    const before = s.state.designs.length;
    const res = await s.installMarketplaceItem('official', 'aurora-bokeh');
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
    expect(s.state.designs).toHaveLength(before);
    expect(s.state.marketplace.installed).toHaveLength(0);
    const missing = await s.installMarketplaceItem('official', 'does-not-exist');
    expect(missing.ok).toBe(false);
  });

  it('keeps user components and saves a new component from elements', async () => {
    const s = new AppStore();
    await s.init();
    expect(s.saveComponent('Empty', [])).toBeNull();
    const els = [
      { ...clone(BUILTIN_PRESETS[0].elements[0]), id: 'a1', position: { x: 100, y: 100 }, size: { width: 60, height: 40 }, z: 1 },
      { ...clone(BUILTIN_PRESETS[0].elements[1] ?? BUILTIN_PRESETS[0].elements[0]), id: 'a2', position: { x: 300, y: 200 }, size: { width: 80, height: 40 }, z: 2 },
    ];
    const comp = s.saveComponent('  Header lockup  ', els)!;
    expect(comp.name).toBe('Header lockup');
    expect(comp.source).toBe('user');
    expect(comp.width).toBe(270);
    expect(comp.height).toBe(140);
    expect(comp.elements[0].position).toEqual({ x: 30, y: 20 });
    expect(comp.elements[1].position).toEqual({ x: 230, y: 120 });
    expect(s.getComponent(comp.id)?.name).toBe('Header lockup');
    await s.persistNow();
    const s2 = new AppStore();
    await s2.init();
    expect(s2.state.components.map((c) => c.id)).toEqual([comp.id]);
    expect(s2.deleteComponent(comp.id)).toBe(true);
    expect(s2.state.components).toEqual([]);
    expect(s2.deleteComponent('missing')).toBe(false);
  });
});

describe('duplicate designs are cleaned up', () => {
  it('keeps one copy of an identical renamed design on load and remaps references', async () => {
    // Older versions lost the installed list and re-added the same item as "Name 2".
    const base = validateDesign(clone(BUILTIN_PRESETS.find((d) => d.origin === 'builtin')!)).design!;
    const copyA = { ...clone(base), id: 'design-a', name: 'Aurora Bokeh', origin: 'imported' as const, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
    const copyB = { ...clone(base), id: 'design-b', name: 'Aurora Bokeh 2', origin: 'imported' as const, createdAt: '2026-02-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z' };
    const state = {
      version: 1,
      designs: [copyA, copyB],
      settings: { defaultDesignId: 'design-b', monitors: { assignments: { '0': 'design-b' } } },
      alarms: [],
      collections: [{ id: 'col-1', name: 'Favs', designIds: ['design-b', 'design-b'] }],
      favorites: ['design-b'],
    };
    mem.set('fsc.state.v1', JSON.stringify(state));
    const s = new AppStore();
    await s.init();
    const imported = s.state.designs.filter((d) => d.origin === 'imported');
    expect(imported.map((d) => d.id)).toEqual(['design-a']);
    expect(s.state.settings.defaultDesignId).toBe('design-a');
    expect(s.state.settings.monitors.assignments['0']).toBe('design-a');
    expect(s.state.favorites).toEqual(['design-a']);
    expect(s.state.collections[0].designIds).toEqual(['design-a']);
  });

  it('re-installing an item adopts an existing identical copy instead of adding "Name 2"', async () => {
    mockFetch(defaultHandlers());
    const s = new AppStore();
    await s.init();
    await s.syncMarketplace(true);
    expect((await s.installMarketplaceItem('official', 'aurora-bokeh')).ok).toBe(true);
    const original = s.state.designs.find((d) => d.name === 'Aurora Bokeh' && d.origin === 'imported')!;
    // Simulate an old-version state: the copy is still in the library, the install record is gone and the name got a suffix.
    s.state.designs = s.state.designs.map((d) => (d.id === original.id ? { ...d, name: 'Aurora Bokeh 2' } : d));
    s.state.marketplace = { ...s.state.marketplace, installed: [] };
    await s.persistNow();
    const savedJson = mem.get('fsc.state.v1')!;
    // Let any pending debounce writes from earlier stores settle before reloading.
    await new Promise((r) => setTimeout(r, 300));
    mem.set('fsc.state.v1', savedJson);
    mockFetch(defaultHandlers());
    const s2 = new AppStore();
    await s2.init();
    await s2.syncMarketplace(true);
    const before = s2.state.designs.length;
    expect(s2.state.designs.some((d) => d.id === original.id)).toBe(true);
    expect((await s2.installMarketplaceItem('official', 'aurora-bokeh')).ok).toBe(true);
    expect(s2.state.designs).toHaveLength(before);
    const copy = s2.state.designs.find((d) => d.id === original.id)!;
    expect(copy.name).toBe('Aurora Bokeh');
    expect(s2.state.marketplace.installed[0].designIds).toEqual([original.id]);
    expect(s2.isMarketplaceItemInstalled('official', 'aurora-bokeh')).toBe(true);
  });

  it('leaves deliberately different designs with the same base name alone', () => {
    const p = clone(BUILTIN_PRESETS.find((d) => d.origin === 'builtin')!);
    const one = { ...p, id: 'u1', name: 'My Clock', origin: 'user' as const };
    const two = { ...p, id: 'u2', name: 'My Clock 2', origin: 'user' as const, theme: { accent: '#123456' } };
    const res = dedupeDesigns([one, two], []);
    expect(res.designs.map((d) => d.id)).toEqual(['u1', 'u2']);
  });

  it('never merges a user copy or built-in with an identical imported copy', () => {
    const p = clone(BUILTIN_PRESETS.find((d) => d.origin === 'builtin')!);
    const imported = { ...p, id: 'i1', name: 'Aurora', origin: 'imported' as const };
    const user = { ...p, id: 'u1', name: 'Aurora', origin: 'user' as const };
    const builtin = { ...p, id: 'b1', name: 'Aurora', origin: 'builtin' as const };
    const res = dedupeDesigns([imported, user, builtin], []);
    expect(res.designs.map((d) => d.id)).toEqual(['i1', 'u1', 'b1']);
    expect(res.remap.size).toBe(0);
  });

  it('remaps history snapshots and saved clock windows as well as the default design', async () => {
    const s = new AppStore();
    await s.init();
    const base = clone(BUILTIN_PRESETS.find((d) => d.origin === 'builtin')!);
    const remap = new Map([['old-id', 'new-id']]);
    const settings = {
      ...s.state.settings,
      defaultDesignId: 'old-id',
      monitors: { ...s.state.settings.monitors, assignments: { '0': 'old-id' } },
      windows: { saved: [{ id: 'w1', designId: 'old-id' } as never], restoreOnLaunch: false },
    };
    const res = applyDesignRemap(remap, {
      settings,
      favorites: ['old-id'],
      collections: [{ id: 'c1', designIds: ['old-id'] }],
      history: [{ id: 'h1', designId: 'old-id', savedAt: '', label: 'Before', reason: 'manual', design: { ...base, id: 'old-id' } }],
      installed: [],
    });
    expect(res.settings.defaultDesignId).toBe('new-id');
    expect(res.settings.monitors.assignments['0']).toBe('new-id');
    expect(res.settings.windows.saved[0].designId).toBe('new-id');
    expect(res.history[0].designId).toBe('new-id');
    expect(res.history[0].design.id).toBe('new-id');
  });
});

describe('marketplace preview safety and retries', () => {
  const source: MarketplaceSource = { id: 'official', name: 'Official', url: OFFICIAL_CATALOG_URL, official: true, addedAt: '' };
  const item: MarketplaceCatalogItem = { id: 'aurora-bokeh', kind: 'design', name: 'Aurora Bokeh', version: '1.0.0', author: 'fsc', description: '', tags: [], license: 'MIT', path: 'submissions/designs/aurora-bokeh.json', updatedAt: '' };

  afterEach(() => {
    clearPreviews();
    vi.useRealTimers();
  });

  it('validates preview designs and blocks remote image and video sources', () => {
    const raw = sampleDesign('design-preview', 'Preview');
    const canvas = raw.canvas as { background: Record<string, unknown> };
    raw.canvas = {
      ...(raw.canvas as object),
      background: {
        ...canvas.background,
        type: 'image',
        color: '#000000',
        image: { src: 'https://evil.example/tracker.png', fit: 'cover', position: 'center', blur: 0, brightness: 1, contrast: 1, saturation: 1, opacity: 1 },
      },
    };
    const clean = sanitizePreviewDesign(raw)!;
    expect(clean.canvas.background.type).toBe('image');
    if (clean.canvas.background.type === 'image') expect(clean.canvas.background.image.src).toBe('');
    expect(sanitizePreviewDesign(null)).toBeNull();

    const plugin = {
      kind: 'plugin', id: 'plugin-preview', name: 'Plugin', version: '1.0.0', author: 'fsc', description: '', license: 'MIT',
      designs: [null, 42, raw], components: [], shaders: [],
    } as unknown as Parameters<typeof sanitizePreviewPackage>[0];
    const cleaned = sanitizePreviewPackage(plugin)!;
    expect(cleaned.kind).toBe('plugin');
    if (cleaned.kind === 'plugin') {
      expect(cleaned.designs).toHaveLength(1);
      expect(cleaned.designs![0].canvas.background.type).toBe('image');
    }
  });

  it('keeps the preview cache when a card is requested again during scrolling', async () => {
    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const pkg = PACKAGES[String(url)];
      return { ok: !!pkg, status: pkg ? 200 : 404, text: async () => JSON.stringify(pkg ?? {}) } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
    clearPreviews();
    const items = [item];
    expect(warmPreviewCache('official', source, items)).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const first = getPreview('official', item.id);
    expect(first?.status).toBe('ready');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Scrolling a card back into view asks for the preview again; the cached entry must be reused.
    warmPreviewCache('official', source, items);
    requestPreview('official', source, item);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getPreview('official', item.id)).toBe(first);
    // Library scroll and warm-up code never clears or replaces the preview cache.
    const noClear = ['src/library/Library.tsx', 'src/library/VirtualDesignGrid.tsx', 'src/marketplace/warm.ts', 'src/app/App.tsx']
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    expect(noClear).not.toContain('clearPreviews');
  });

  it('ignores a stale response after clearPreviews and retries a transient failure', async () => {
    vi.useFakeTimers();
    let resolvePending: ((r: Response) => void) | null = null;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { resolvePending = resolve; })));
    clearPreviews();
    requestPreview('official', source, item);
    expect(getPreview('official', item.id)?.status).toBe('loading');
    clearPreviews();
    expect(getPreview('official', item.id)).toBeUndefined();
    resolvePending!({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(PACKAGES[`${BASE}submissions/designs/aurora-bokeh.json`]),
    } as Response);
    await vi.advanceTimersByTimeAsync(0);
    expect(getPreview('official', item.id)).toBeUndefined();

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, text: async () => 'error' }) as Response));
    requestPreview('official', source, item);
    await vi.advanceTimersByTimeAsync(0);
    expect(getPreview('official', item.id)?.status).toBe('error');
    await vi.advanceTimersByTimeAsync(PREVIEW_RETRY_MS);
    expect(getPreview('official', item.id)).toBeUndefined();
  });
});

describe('shared marketplace designs stay installed', () => {
  it('uninstall keeps a design another install record still uses and adoption never renames a built-in', async () => {
    const pkg = PACKAGES[`${BASE}submissions/designs/aurora-bokeh.json`] as Record<string, unknown>;
    const catalog = {
      ...CATALOG,
      items: [
        { ...CATALOG.items[0], id: 'shared-a', name: 'Shared A', path: 'submissions/designs/a.json' },
        { ...CATALOG.items[0], id: 'shared-b', name: 'Shared B', path: 'submissions/designs/b.json' },
      ],
    };
    mockFetch({
      [OFFICIAL_CATALOG_URL]: catalog,
      [`${BASE}submissions/designs/a.json`]: { ...pkg, id: 'shared-a', name: 'Shared A' },
      [`${BASE}submissions/designs/b.json`]: { ...pkg, id: 'shared-b', name: 'Shared B' },
    });
    const s = new AppStore();
    await s.init();
    await s.syncMarketplace(true);
    // A built-in with the same content and base name must stay built-in and keep its name.
    const builtin = { ...(sampleDesign('builtin-dup', 'Aurora Bokeh 2') as object), origin: 'builtin' as const };
    s.state.designs = [builtin as (typeof s.state.designs)[number], ...s.state.designs];
    expect((await s.installMarketplaceItem('official', 'shared-a')).ok).toBe(true);
    expect((await s.installMarketplaceItem('official', 'shared-b')).ok).toBe(true);
    const installed = s.state.marketplace.installed;
    expect(installed).toHaveLength(2);
    expect(installed[0].designIds).toEqual(installed[1].designIds);
    const designId = installed[0].designIds[0];
    expect(designId).not.toBe('builtin-dup');
    const keptBuiltin = s.state.designs.find((d) => d.id === 'builtin-dup')!;
    expect(keptBuiltin.name).toBe('Aurora Bokeh 2');
    expect(keptBuiltin.origin).toBe('builtin');

    expect(s.uninstallMarketplaceItem(installed[0].installId)).toBe(true);
    expect(s.state.designs.some((d) => d.id === designId)).toBe(true);
    expect(s.uninstallMarketplaceItem(installed[1].installId)).toBe(true);
    expect(s.state.designs.some((d) => d.id === designId)).toBe(false);
    expect(s.state.designs.some((d) => d.id === 'builtin-dup')).toBe(true);
  });
});
