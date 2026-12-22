/**
 * Decentralized marketplace client helpers.
 *
 * A marketplace source is any HTTPS URL that serves a catalog.json written in the
 * Fullscreen Clock catalog format (schemaVersion 1). The official repository
 * (Nom-nom-hub/fullscreen-clock) is the default source; third parties can host
 * their own compatible catalog and users add it by URL or as `owner/repo`.
 * Catalog and package data is always treated as untrusted JSON: it is parsed,
 * size-limited and sanitized here, then validated by the schema before use.
 */
import type {
  CachedCatalog,
  InstalledMarketplaceItem,
  MarketplaceCatalog,
  MarketplaceCatalogItem,
  MarketplaceData,
  MarketplaceDesignPackage,
  MarketplaceKind,
  MarketplacePackage,
  MarketplacePluginPackage,
  MarketplacePluginShader,
  MarketplaceSource,
} from '../schema/types';
import { sanitizeShaderGlsl } from './shaderCode';

export const OFFICIAL_CATALOG_URL = 'https://raw.githubusercontent.com/Nom-nom-hub/fullscreen-clock/main/marketplace/catalog.json';

const ID_RE = /^[a-z0-9][a-z0-9-]{2,47}$/;
const SHADER_ID_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const MAX_ITEMS = 200;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function str(v: unknown, fallback = '', max = 200): string {
  if (typeof v !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}

function strList(v: unknown, maxItems = 8, maxLen = 24): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === 'string')
    .map((x) => str(x, '', maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

export function defaultSources(): MarketplaceSource[] {
  return [
    {
      id: 'official',
      name: 'Official Fullscreen Clock',
      url: OFFICIAL_CATALOG_URL,
      official: true,
      addedAt: new Date().toISOString(),
    },
  ];
}

export function emptyMarketplaceData(): MarketplaceData {
  return { sources: defaultSources(), installed: [], shaders: [], catalogs: {} };
}

/** Stable short id for a source URL (djb2 hash). */
export function sourceIdForUrl(url: string): string {
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = ((h << 5) + h + url.charCodeAt(i)) >>> 0;
  return `src-${h.toString(16).padStart(8, '0')}`;
}

/** Accept `owner/repo`, a GitHub repository URL, or a direct HTTPS catalog.json URL. */
export function normalizeSourceUrl(input: string): string | null {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw || raw.length > 400 || /\s/.test(raw)) return null;
  if (/^https:\/\//i.test(raw)) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    if (u.protocol !== 'https:' || !u.hostname) return null;
    if (u.hostname === 'github.com' || u.hostname === 'www.github.com') {
      const parts = u.pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
      if (parts.length < 2) return null;
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/i, '');
      if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
      return `https://raw.githubusercontent.com/${owner}/${repo}/main/marketplace/catalog.json`;
    }
    return u.toString();
  }
  // owner/repo shorthand
  const m = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(raw);
  if (m) {
    const owner = m[1];
    const repo = m[2].replace(/\.git$/i, '');
    if (!owner || !repo) return null;
    return `https://raw.githubusercontent.com/${owner}/${repo}/main/marketplace/catalog.json`;
  }
  return null;
}

/** Resolve an item package path relative to the catalog URL. Only HTTPS targets are allowed. */
export function resolveItemUrl(catalogUrl: string, path: string): string | null {
  if (typeof catalogUrl !== 'string' || typeof path !== 'string') return null;
  try {
    const base = new URL(catalogUrl);
    if (base.protocol !== 'https:') return null;
    const resolved = new URL(path, base);
    if (resolved.protocol !== 'https:') return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function parseItem(v: unknown): MarketplaceCatalogItem | null {
  if (!isObj(v)) return null;
  const id = str(v.id, '', 48);
  if (!ID_RE.test(id)) return null;
  const kind = v.kind === 'design' || v.kind === 'plugin' ? (v.kind as MarketplaceKind) : null;
  if (!kind) return null;
  const path = str(v.path, '', 300);
  if (!path || path.startsWith('/') || path.includes('\\') || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.split('/').includes('..') || !path.endsWith('.json')) return null;
  const version = str(v.version, '1.0.0', 24) || '1.0.0';
  return {
    id,
    kind,
    name: str(v.name, id, 60) || id,
    version,
    author: str(v.author, 'Unknown', 60) || 'Unknown',
    description: str(v.description, '', 300),
    tags: strList(v.tags),
    license: str(v.license, 'MIT', 40) || 'MIT',
    path,
    updatedAt: str(v.updatedAt, '', 40),
  };
}

/** Validate and sanitize an unknown catalog payload. Returns null when it is not a catalog. */
export function parseCatalog(raw: unknown): MarketplaceCatalog | null {
  if (!isObj(raw)) return null;
  if (raw.schemaVersion !== 1) return null;
  if (!Array.isArray(raw.items)) return null;
  const items: MarketplaceCatalogItem[] = [];
  const seen = new Set<string>();
  for (const entry of raw.items.slice(0, MAX_ITEMS)) {
    const item = parseItem(entry);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return {
    schemaVersion: 1,
    name: str(raw.name, 'Marketplace', 80) || 'Marketplace',
    description: str(raw.description, '', 300),
    generatedAt: str(raw.generatedAt, '', 40),
    items,
  };
}

/** Validate and sanitize an unknown package payload. */
export function parsePackage(raw: unknown): MarketplacePackage | null {
  if (!isObj(raw)) return null;
  const kind = raw.kind;
  if (kind !== 'design' && kind !== 'plugin') return null;
  const id = str(raw.id, '', 48);
  if (!ID_RE.test(id)) return null;
  const base = {
    id,
    name: str(raw.name, id, 60) || id,
    version: str(raw.version, '1.0.0', 24) || '1.0.0',
    author: str(raw.author, 'Unknown', 60) || 'Unknown',
    description: str(raw.description, '', 300),
    license: str(raw.license, 'MIT', 40) || 'MIT',
  };
  if (kind === 'design') {
    if (!isObj(raw.design)) return null;
    const pkg: MarketplaceDesignPackage = { kind: 'design', ...base, design: raw.design as unknown as MarketplaceDesignPackage['design'] };
    return pkg;
  }
  const designs = Array.isArray(raw.designs) ? raw.designs.slice(0, 8).filter(isObj) : [];
  const components = Array.isArray(raw.components) ? raw.components.slice(0, 8).filter(isObj) : [];
  const shaders: MarketplacePluginShader[] = [];
  const seenShader = new Set<string>();
  if (Array.isArray(raw.shaders)) {
    for (const entry of raw.shaders.slice(0, 8)) {
      if (!isObj(entry)) continue;
      const sid = str(entry.id, '', 48);
      if (!SHADER_ID_RE.test(sid) || seenShader.has(sid)) continue;
      const glsl = sanitizeShaderGlsl(entry.glsl);
      if (!glsl) continue;
      seenShader.add(sid);
      shaders.push({ id: sid, name: str(entry.name, sid, 60) || sid, glsl });
    }
  }
  const pkg: MarketplacePluginPackage = {
    kind: 'plugin',
    ...base,
    designs: designs as unknown as MarketplaceDesignPackage['design'][],
    components: components as unknown as NonNullable<MarketplacePluginPackage['components']>,
    shaders,
  };
  return pkg;
}

export type FetchResult = { ok: true; value: unknown } | { ok: false; error: string };

/** Fetch and parse JSON with a timeout. Never throws. */
export async function fetchJson(url: string, timeoutMs = 12000): Promise<FetchResult> {
  let resolved: string | null = null;
  try {
    const u = new URL(url);
    if (u.protocol === 'https:') resolved = u.toString();
  } catch {
    resolved = null;
  }
  if (!resolved) return { ok: false, error: 'Only HTTPS addresses are allowed.' };
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    if (typeof fetch !== 'function') return { ok: false, error: 'Network access is not available.' };
    const res = await fetch(resolved, { signal: controller?.signal, headers: { Accept: 'application/json' }, credentials: 'omit' });
    if (!res.ok) return { ok: false, error: `Server answered HTTP ${res.status}.` };
    const text = await res.text();
    if (text.length > 3_000_000) return { ok: false, error: 'Response is too large.' };
    try {
      return { ok: true, value: JSON.parse(text) as unknown };
    } catch {
      return { ok: false, error: 'Response is not valid JSON.' };
    }
  } catch (e) {
    const msg = (e as Error)?.name === 'AbortError' ? 'Request timed out.' : 'Could not reach the server.';
    return { ok: false, error: msg };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchCatalog(url: string): Promise<MarketplaceCatalog> {
  const res = await fetchJson(url);
  if (!res.ok) throw new Error(res.error);
  const catalog = parseCatalog(res.value);
  if (!catalog) throw new Error('The catalog file is not valid (expected schemaVersion 1 with an items list).');
  return catalog;
}

export async function fetchPackage(catalogUrl: string, item: MarketplaceCatalogItem): Promise<MarketplacePackage> {
  const url = resolveItemUrl(catalogUrl, item.path);
  if (!url) throw new Error('The item path is not valid for this source.');
  const res = await fetchJson(url);
  if (!res.ok) throw new Error(res.error);
  const pkg = parsePackage(res.value);
  if (!pkg) throw new Error('The item package is not valid.');
  if (pkg.id !== item.id) throw new Error('The item package does not match the catalog entry.');
  return pkg;
}

export interface MergedCatalogEntry {
  sourceId: string;
  source: MarketplaceSource;
  catalog: MarketplaceCatalog;
  item: MarketplaceCatalogItem;
}

/** Merge cached catalogs in source order (official first), then item order. */
export function mergeCatalog(catalogs: Record<string, CachedCatalog>, sources: MarketplaceSource[]): MergedCatalogEntry[] {
  const ordered = [...sources].sort((a, b) => Number(b.official) - Number(a.official));
  const out: MergedCatalogEntry[] = [];
  const seen = new Set<string>();
  for (const source of ordered) {
    const cached = catalogs[source.id];
    if (!cached?.catalog || !Array.isArray(cached.catalog.items)) continue;
    for (const item of cached.catalog.items) {
      const key = `${source.id}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ sourceId: source.id, source, catalog: cached.catalog, item });
    }
  }
  return out;
}

export function isItemInstalled(marketplace: MarketplaceData, sourceId: string, catalogId: string): boolean {
  return marketplace.installed.some((it) => it.sourceId === sourceId && it.catalogId === catalogId);
}

/** Sanitize persisted marketplace data (old or hostile payloads fall back to the official source). */
export function sanitizeMarketplaceData(raw: unknown): MarketplaceData {
  const base = emptyMarketplaceData();
  if (!isObj(raw)) return base;
  const sources: MarketplaceSource[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.sources)) {
    for (const s of raw.sources.slice(0, 20)) {
      if (!isObj(s)) continue;
      const url = normalizeSourceUrl(str(s.url, '', 400));
      if (!url) continue;
      const id = ID_RE.test(str(s.id, '', 48)) || /^src-[0-9a-f]{8}$/.test(str(s.id, '', 48)) ? str(s.id, '', 48) : sourceIdForUrl(url);
      if (seen.has(id) || seen.has(url)) continue;
      seen.add(id);
      seen.add(url);
      const official = url === OFFICIAL_CATALOG_URL;
      if (official) seen.add('__official__');
      sources.push({
        id: official ? 'official' : id,
        name: str(s.name, 'Source', 60) || 'Source',
        url,
        official,
        addedAt: str(s.addedAt, new Date().toISOString(), 40),
      });
    }
  }
  // Make sure the official source is always available.
  if (!sources.some((s) => s.official)) sources.unshift(...defaultSources());
  const installed: InstalledMarketplaceItem[] = [];
  if (Array.isArray(raw.installed)) {
    for (const it of raw.installed.slice(0, 200)) {
      if (!isObj(it)) continue;
      const kind = it.kind === 'design' || it.kind === 'plugin' ? (it.kind as MarketplaceKind) : null;
      if (!kind) continue;
      const catalogId = str(it.catalogId, '', 48);
      const installId = str(it.installId, '', 64);
      if (!ID_RE.test(catalogId) || !installId) continue;
      installed.push({
        installId,
        catalogId,
        sourceId: str(it.sourceId, 'official', 48) || 'official',
        kind,
        name: str(it.name, catalogId, 60) || catalogId,
        version: str(it.version, '1.0.0', 24),
        installedAt: str(it.installedAt, '', 40),
        designIds: strList(it.designIds, 40, 64),
        componentIds: strList(it.componentIds, 40, 64),
        shaderIds: strList(it.shaderIds, 40, 48),
      });
    }
  }
  const shaders: MarketplacePluginShader[] = [];
  const seenShaders = new Set<string>();
  if (Array.isArray(raw.shaders)) {
    for (const s of raw.shaders.slice(0, 64)) {
      if (!isObj(s)) continue;
      const sid = str(s.id, '', 48);
      const glsl = sanitizeShaderGlsl(s.glsl);
      if (!SHADER_ID_RE.test(sid) || !glsl || seenShaders.has(sid)) continue;
      seenShaders.add(sid);
      shaders.push({ id: sid, name: str(s.name, sid, 60) || sid, glsl });
    }
  }
  const catalogs: Record<string, CachedCatalog> = {};
  if (isObj(raw.catalogs)) {
    for (const [sourceId, entry] of Object.entries(raw.catalogs).slice(0, 20)) {
      if (!isObj(entry)) continue;
      const catalog = parseCatalog(entry.catalog);
      const fetchedAt = typeof entry.fetchedAt === 'number' && Number.isFinite(entry.fetchedAt) ? entry.fetchedAt : 0;
      if (!catalog || !sources.some((s) => s.id === sourceId)) continue;
      catalogs[sourceId] = { fetchedAt, catalog };
    }
  }
  return { sources, installed, shaders, catalogs };
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Short relative time such as "5 min ago" or "2 days ago". */
export function relativeTime(ts: number, now = Date.now()): string {
  if (!Number.isFinite(ts) || ts <= 0) return 'never';
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}
