import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button, Icon, Segmented, Select, TextInput } from '../components/ui';
import { appStore, useApp } from '../store/appStore';
import type { MarketplaceCatalogItem, MarketplaceSource, Settings } from '../schema/types';
import { isItemInstalled, mergeCatalog, relativeTime } from '../services/marketplace';
import { StageSurface } from '../clock/Stage';
import { clearPreviews, getPreview, requestPreview, subscribePreviews } from './previews';

type KindFilter = 'design' | 'plugin' | 'installed';

function kindLabel(kind: string): string {
  return kind === 'plugin' ? 'Plugin' : 'Design';
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Live preview of a marketplace package, fetched on demand and cached for the session. */
const MarketplacePreview = memo(function MarketplacePreview({ sourceId, source, item, settings }: { sourceId: string; source: MarketplaceSource; item: MarketplaceCatalogItem; settings: Settings }) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const entry = useSyncExternalStore(
    subscribePreviews,
    () => getPreview(sourceId, item.id),
    () => undefined
  );
  useEffect(() => {
    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (rows) => setInView(rows.some((r) => r.isIntersecting)),
      { rootMargin: '240px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // Re-request when a sync clears the cache or after a failed preview is cleared for retry.
  const entryStatus = entry?.status;
  useEffect(() => {
    if (inView) requestPreview(sourceId, source, item);
  }, [inView, sourceId, source.url, item.id, entryStatus]);

  const pkg = entry?.status === 'ready' ? entry.pkg : null;
  const previewDesign = pkg ? (pkg.kind === 'design' ? pkg.design : pkg.designs?.[0]) : null;

  const contents: string[] = [];
  if (pkg && pkg.kind === 'plugin') {
    if (pkg.designs?.length) contents.push(plural(pkg.designs.length, 'design'));
    if (pkg.components?.length) contents.push(plural(pkg.components.length, 'component'));
    if (pkg.shaders?.length) contents.push(plural(pkg.shaders.length, 'shader'));
  }

  let body: ReactNode;
  if (pkg && previewDesign) {
    // Keep the loaded preview mounted but pause it when the card scrolls away.
    body = (
      <div className="mkt-preview-stage">
        <StageSurface design={previewDesign} settings={settings} playing={inView} />
      </div>
    );
  } else if (!inView || !entry || entry.status === 'loading') {
    body = (
      <div className="mkt-preview-placeholder" aria-hidden="true">
        <span className="mkt-preview-shimmer" />
        <Icon name={item.kind === 'plugin' ? 'grid' : 'clock'} size={22} />
      </div>
    );
  } else if (entry.status === 'error') {
    body = (
      <div className="mkt-preview-placeholder is-error">
        <Icon name="warning" size={18} />
        <span>Preview unavailable</span>
      </div>
    );
  } else if (pkg && pkg.kind === 'plugin') {
    const names = [...(pkg.shaders ?? []).map((x) => x.name), ...(pkg.components ?? []).map((x) => x.name)].slice(0, 3);
    body = (
      <div className="mkt-preview-placeholder is-plugin">
        <Icon name="grid" size={20} />
        <span>{names.length ? names.join(' · ') : 'Plugin'}</span>
      </div>
    );
  } else {
    body = (
      <div className="mkt-preview-placeholder" aria-hidden="true">
        <Icon name="clock" size={22} />
      </div>
    );
  }

  return (
    <div ref={holderRef} className={`mkt-preview ${item.kind === 'plugin' ? 'is-plugin' : ''}`} aria-hidden="true">
      {body}
      <span className={`badge mkt-preview-badge ${item.kind === 'plugin' ? 'mkt-badge-plugin' : 'mkt-badge-design'}`}>{kindLabel(item.kind)}</span>
      {contents.length > 0 ? (
        <div className="mkt-preview-contents">
          <Icon name="grid" size={12} />
          <span>{contents.join(' · ')}</span>
        </div>
      ) : null}
    </div>
  );
});

export function Marketplace() {
  const app = useApp();
  const m = app.marketplace;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<KindFilter>('design');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [syncing, setSyncing] = useState(false);
  const [syncErrors, setSyncErrors] = useState<string[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [sourceInput, setSourceInput] = useState('');
  const [sourceName, setSourceName] = useState('');
  const autoSynced = useRef(false);

  // First visit: pull the official catalog in the background if nothing is cached yet.
  useEffect(() => {
    if (!app.ready || autoSynced.current) return;
    autoSynced.current = true;
    const hasAny = Object.keys(appStore.state.marketplace.catalogs).length > 0;
    void appStore.syncMarketplace(!hasAny);
  }, [app.ready]);

  // Removing a source while it is the active filter must not leave an empty, dangling filter.
  useEffect(() => {
    if (sourceFilter !== 'all' && !m.sources.some((s) => s.id === sourceFilter)) setSourceFilter('all');
  }, [m.sources, sourceFilter]);

  const entries = useMemo(() => mergeCatalog(m.catalogs, m.sources), [m.catalogs, m.sources]);

  const counts = useMemo(
    () => ({
      design: entries.filter((e) => e.item.kind === 'design').length,
      plugin: entries.filter((e) => e.item.kind === 'plugin').length,
      installed: m.installed.length,
    }),
    [entries, m.installed.length]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (kind === 'installed') return [];
    return entries.filter((e) => {
      if (e.item.kind !== kind) return false;
      if (sourceFilter !== 'all' && e.sourceId !== sourceFilter) return false;
      if (!q) return true;
      const hay = `${e.item.name} ${e.item.description} ${e.item.author} ${e.item.tags.join(' ')} ${e.source.name}`.toLowerCase();
      return hay.includes(q);
    });
  }, [entries, query, kind, sourceFilter]);

  const lastSync = useMemo(() => {
    const times = Object.values(m.catalogs).map((c) => c.fetchedAt).filter((t) => Number.isFinite(t) && t > 0);
    return times.length ? Math.max(...times) : 0;
  }, [m.catalogs]);

  const hasCache = Object.keys(m.catalogs).length > 0;

  const syncNow = async () => {
    if (syncing) return;
    setSyncing(true);
    setSyncErrors([]);
    try {
      const res = await appStore.syncMarketplace(true);
      clearPreviews();
      setSyncErrors(res.errors);
    } finally {
      setSyncing(false);
    }
  };

  const install = async (sourceId: string, item: MarketplaceCatalogItem) => {
    const key = `${sourceId}:${item.id}`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      await appStore.installMarketplaceItem(sourceId, item.id);
    } finally {
      setBusyKey(null);
    }
  };

  const addSource = async () => {
    const src = appStore.addMarketplaceSource(sourceInput, sourceName);
    if (!src) return;
    setSourceInput('');
    setSourceName('');
    setAddOpen(false);
    setSyncing(true);
    try {
      const res = await appStore.syncMarketplace(true);
      setSyncErrors(res.errors);
    } finally {
      setSyncing(false);
    }
  };

  const sourceNameById = (id: string) => m.sources.find((s) => s.id === id)?.name ?? id;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="page-eyebrow"><Icon name="grid" size={13} /> Catalog</div>
          <h1 className="page-title">Marketplace</h1>
          <p className="page-sub">
            Install designs, shaders, widgets and components from the official repository and from other compatible repositories.
            Everything is downloaded from the source you choose and stored on this device.
          </p>
        </div>
        <div className="page-actions">
          <Button variant="primary" icon="reset" onClick={() => void syncNow()} disabled={syncing}>
            {syncing ? 'Syncing…' : 'Sync catalog'}
          </Button>
        </div>
      </div>

      {syncErrors.length > 0 ? (
        <div className="mkt-notice mkt-notice-warn" role="status">
          <Icon name="warning" size={15} />
          <div>
            <strong>Some sources did not answer.</strong>
            <ul>
              {syncErrors.slice(0, 4).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {hasCache ? <span>The cached catalog stays available below.</span> : null}
          </div>
        </div>
      ) : null}

      <div className="mkt-layout">
        <section className="card mkt-sources" aria-label="Marketplace sources">
          <div className="mkt-section-head">
            <div>
              <h2 className="card-title">Sources</h2>
              <p className="card-desc" style={{ marginBottom: 0 }}>
                Each source is one HTTPS <code>catalog.json</code>. The official repository is always included.
                {hasCache ? ` Catalog last updated ${relativeTime(lastSync)}.` : ' No catalog downloaded yet.'}
              </p>
            </div>
            <Button variant="ghost" size="sm" icon="plus" onClick={() => setAddOpen((v) => !v)} aria-expanded={addOpen}>
              Add source
            </Button>
          </div>

          {addOpen ? (
            <form
              className="mkt-add-source"
              onSubmit={(e) => {
                e.preventDefault();
                void addSource();
              }}
            >
              <label className="mkt-field">
                <span>Repository or catalog link</span>
                <TextInput value={sourceInput} onChange={setSourceInput} placeholder="owner/repo or https://example.com/marketplace/catalog.json" ariaLabel="Repository or catalog link" maxLength={300} />
              </label>
              <label className="mkt-field">
                <span>Name (optional)</span>
                <TextInput value={sourceName} onChange={setSourceName} placeholder="My marketplace" ariaLabel="Source name" maxLength={60} />
              </label>
              <div className="mkt-form-actions">
                <Button variant="ghost" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
                <Button variant="primary" size="sm" icon="plus" type="submit" disabled={!sourceInput.trim() || syncing}>
                  Add and sync
                </Button>
              </div>
            </form>
          ) : null}

          <ul className="mkt-source-list">
            {m.sources.map((s: MarketplaceSource) => {
              const cached = m.catalogs[s.id];
              return (
                <li key={s.id} className="mkt-source-row">
                  <div className="mkt-source-main">
                    <div className="mkt-source-name">
                      {s.name}
                      {s.official ? <span className="badge badge-accent">Official</span> : <span className="badge">Third party</span>}
                    </div>
                    <div className="mkt-source-url" title={s.url}>{s.url}</div>
                    <div className="mkt-source-meta">
                      {cached ? `${cached.catalog.items.length} item${cached.catalog.items.length === 1 ? '' : 's'} · updated ${relativeTime(cached.fetchedAt)}` : 'Not synced yet'}
                    </div>
                  </div>
                  {!s.official ? (
                    <Button variant="ghost" size="sm" icon="trash" onClick={() => appStore.removeMarketplaceSource(s.id)} aria-label={`Remove source ${s.name}`}>
                      Remove
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-label="Catalog">
          <div className="mkt-tabs">
            <Segmented
              value={kind}
              onChange={(v) => setKind(v as KindFilter)}
              ariaLabel="Marketplace section"
              options={[
                { value: 'design', label: `Designs (${counts.design})` },
                { value: 'plugin', label: `Plugins (${counts.plugin})` },
                { value: 'installed', label: `Installed (${counts.installed})` },
              ]}
            />
          </div>
          {kind !== 'installed' ? (
            <div className="lib-toolbar mkt-toolbar">
              <div className="search">
                <Icon name="search" size={15} />
                <input
                  className="input"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={kind === 'plugin' ? 'Search plugins…' : 'Search designs…'}
                  aria-label="Search marketplace"
                />
              </div>
              <Select
                value={sourceFilter}
                onChange={setSourceFilter}
                ariaLabel="Filter by source"
                options={[{ value: 'all', label: 'All sources' }, ...m.sources.map((s) => ({ value: s.id, label: s.name }))]}
              />
            </div>
          ) : null}

          {kind !== 'installed' && (filtered.length === 0 ? (
            <div className="card mkt-empty">
              <Icon name="grid" size={22} />
              {entries.length === 0 ? (
                <>
                  <h3 className="card-title">No catalog downloaded yet</h3>
                  <p className="card-desc" style={{ marginBottom: '0.9rem' }}>
                    Press “Sync catalog” to download the official catalog, or add another repository above.
                    {hasCache ? '' : ' If you are offline, the marketplace stays empty until a sync succeeds.'}
                  </p>
                  <Button variant="primary" icon="reset" onClick={() => void syncNow()} disabled={syncing}>
                    {syncing ? 'Syncing…' : 'Sync catalog'}
                  </Button>
                </>
              ) : (
                <>
                  <h3 className="card-title">No items match</h3>
                  <p className="card-desc" style={{ marginBottom: 0 }}>Try another search, kind or source.</p>
                </>
              )}
            </div>
          ) : (
            <div className="mkt-grid">
              {filtered.map(({ sourceId, source, item }) => {
                const key = `${sourceId}:${item.id}`;
                const installedRec = m.installed.find((it) => it.sourceId === sourceId && it.catalogId === item.id);
                const isInstalled = isItemInstalled(m, sourceId, item.id);
                const busy = busyKey === key;
                return (
                  <article key={key} className="card mkt-card">
                    <MarketplacePreview sourceId={sourceId} source={source} item={item} settings={app.settings} />
                    <div className="mkt-card-body">
                    <div className="mkt-card-top">
                      <h3 className="mkt-card-name">{item.name}</h3>
                    </div>
                    <div className="mkt-card-meta">
                      v{item.version} · {item.author} · {source.name}
                      {item.license ? ` · ${item.license}` : ''}
                    </div>
                    {item.description ? <p className="mkt-card-desc">{item.description}</p> : null}
                    {item.tags.length > 0 ? (
                      <div className="mkt-tags">
                        {item.tags.map((t) => (
                          <span key={t} className="chip chip-sm">{t}</span>
                        ))}
                      </div>
                    ) : null}
                    {installedRec ? (
                      <div className="mkt-installed-note">
                        Installed {relativeTime(Date.parse(installedRec.installedAt) || 0)}
                        {installedRec.kind === 'plugin'
                          ? ` · ${installedRec.designIds.length} design${installedRec.designIds.length === 1 ? '' : 's'}, ${installedRec.componentIds.length} component${installedRec.componentIds.length === 1 ? '' : 's'}, ${installedRec.shaderIds.length} shader${installedRec.shaderIds.length === 1 ? '' : 's'}`
                          : ''}
                      </div>
                    ) : null}
                    <div className="mkt-card-actions">
                      {isInstalled && installedRec ? (
                        <Button variant="ghost" size="sm" icon="trash" onClick={() => appStore.uninstallMarketplaceItem(installedRec.installId)} aria-label={`Uninstall ${item.name}`}>
                          Uninstall
                        </Button>
                      ) : (
                        <Button variant="primary" size="sm" icon="download" disabled={busy || !!busyKey} onClick={() => void install(sourceId, item)} aria-label={`Install ${item.name}`}>
                          {busy ? 'Installing…' : 'Install'}
                        </Button>
                      )}
                    </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ))}
        </section>

        {kind === 'installed' ? (
        <section className="card" aria-label="Installed items">
          <div className="mkt-section-head">
            <div>
              <h2 className="card-title">Installed</h2>
              <p className="card-desc" style={{ marginBottom: 0 }}>
                Installed designs appear in the Library. Plugin shaders are available in Studio → Canvas &amp; background → Shader,
                and plugin components in Studio → Elements → Components.
              </p>
            </div>
          </div>
          {m.installed.length === 0 ? (
            <p className="mkt-muted">Nothing installed yet. Pick an item from the catalog above.</p>
          ) : (
            <ul className="mkt-installed-list">
              {m.installed.map((it) => (
                <li key={it.installId} className="mkt-installed-row">
                  <div className="mkt-installed-main">
                    <div className="mkt-source-name">
                      {it.name}
                      <span className="badge">{kindLabel(it.kind)}</span>
                      <span className="mkt-muted">v{it.version}</span>
                    </div>
                    <div className="mkt-source-meta">
                      {sourceNameById(it.sourceId)} · installed {relativeTime(Date.parse(it.installedAt) || 0)}
                      {it.kind === 'plugin'
                        ? ` · ${it.designIds.length} design${it.designIds.length === 1 ? '' : 's'}, ${it.componentIds.length} component${it.componentIds.length === 1 ? '' : 's'}, ${it.shaderIds.length} shader${it.shaderIds.length === 1 ? '' : 's'}`
                        : ''}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" icon="trash" onClick={() => appStore.uninstallMarketplaceItem(it.installId)} aria-label={`Uninstall ${it.name}`}>
                    Uninstall
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        ) : null}
      </div>
    </div>
  );
}
