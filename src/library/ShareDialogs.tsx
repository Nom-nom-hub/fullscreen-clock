import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Icon, Modal, Segmented, Select, TextInput } from '../components/ui';
import { SCHEMA_VERSION, type Design } from '../schema/types';
import { APP_VERSION, SHARE_FORMAT_VERSION, shareFileName, type ShareKind } from '../schema/share';
import { downloadText } from '../schema/io';
import {
  exportPortableShareCollection,
  exportPortableShareDesign,
  exportPortableSharePlaylist,
  planPortableImport,
  type ImportConflictChoice,
  type PortableImportPlan,
} from '../services/portable';
import { copyDesignAsText, readClipboardText, saveShareFile } from '../services/shareActions';
import { isDesktop, writeMarketplacePackage } from '../services/desktop';
import {
  buildMarketplacePackage,
  createDesignPreviewPng,
  defaultMarketplaceMeta,
  isPngBase64,
  validateMarketplaceDesignPackage,
  type MarketplaceMeta,
} from '../services/marketplacePackage';
import { appStore, useApp } from '../store/appStore';
import { toast } from '../services/notify';

const KIND_LABEL: Record<ShareKind, string> = {
  design: 'Single design',
  collection: 'Collection',
  playlist: 'Monitor playlist',
};

/** Static PNG preview generated from the design, so the card is never blank and needs no live clock. */
function SharePreviewImage({ design }: { design: Design }) {
  const src = useMemo(() => `data:image/png;base64,${createDesignPreviewPng(design).base64}`, [design]);
  return <img className="share-preview-img" src={src} alt={`${design.name} preview`} />;
}

/* ------------------------------ Share .fsc dialog ------------------------------ */

export function ShareLibraryDialog({
  open,
  onClose,
  initialTab = 'design',
  initialDesignId,
  initialCollectionId,
}: {
  open: boolean;
  onClose: () => void;
  initialTab?: ShareKind;
  initialDesignId?: string | null;
  initialCollectionId?: string | null;
}) {
  const app = useApp();
  const [tab, setTab] = useState<ShareKind>(initialTab);
  const [designId, setDesignId] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [playlistId, setPlaylistId] = useState('');
  const [busy, setBusy] = useState<'export' | 'copy' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setError('');
    setBusy(null);
    const firstDesign = initialDesignId && app.designs.some((d) => d.id === initialDesignId)
      ? initialDesignId
      : app.designs.find((d) => d.origin !== 'builtin')?.id ?? app.designs[0]?.id ?? '';
    setDesignId(firstDesign);
    setCollectionId(initialCollectionId && app.collections.some((c) => c.id === initialCollectionId) ? initialCollectionId : app.collections[0]?.id ?? '');
    setPlaylistId(app.playlists[0]?.id ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const design = app.designs.find((d) => d.id === designId) ?? null;
  const collection = app.collections.find((c) => c.id === collectionId) ?? null;
  const playlist = app.playlists.find((p) => p.id === playlistId) ?? null;

  const chosenCount = tab === 'design' ? (design ? 1 : 0) : tab === 'collection' ? (collection?.designIds.length ?? 0) : (playlist?.designIds.length ?? 0);
  const canShare = chosenCount > 0;

  const exportShare = async () => {
    if (!canShare) return;
    setBusy('export');
    setError('');
    try {
      const res = tab === 'design' && design
        ? await exportPortableShareDesign(design, app.collections)
        : tab === 'collection' && collection
          ? await exportPortableShareCollection(collection, app.designs)
          : playlist
            ? await exportPortableSharePlaylist(playlist, app.designs)
            : null;
      if (!res) throw new Error('Choose something to share first.');
      const saved = await saveShareFile(res.name, res.text);
      const where = saved.path ? saved.path : `Downloads/${res.name}`;
      toast({
        title: `Shared ${res.name}`,
        body: `${chosenCount} ${chosenCount === 1 ? 'design' : 'designs'}${res.assetCount ? ` with ${res.assetCount} video file${res.assetCount === 1 ? '' : 's'}` : ''} · ${where}`,
        tone: 'success',
      });
      onClose();
    } catch (e) {
      setError((e as Error).message || 'The share file could not be made.');
    } finally {
      setBusy(null);
    }
  };

  const copyDesign = async () => {
    if (!design) return;
    setBusy('copy');
    setError('');
    try {
      await copyDesignAsText(design, { collections: app.collections });
      toast({
        title: 'Copied as share text',
        body: `“${design.name}” is on the clipboard. Paste it into a chat or email, or use Paste in another Library.`,
        tone: 'success',
      });
      onClose();
    } catch (e) {
      setError((e as Error).message || 'The design could not be copied.');
    } finally {
      setBusy(null);
    }
  };

  const previewId = shareFileName(tab === 'design' ? design?.name ?? 'design' : tab === 'collection' ? collection?.name ?? 'collection' : playlist?.name ?? 'playlist');

  return (
    <Modal
      open={open}
      title="Share a design"
      width={620}
      onClose={() => { if (!busy) onClose(); }}
      footer={
        <>
          <Button onClick={onClose} disabled={!!busy}>Cancel</Button>
          {tab === 'design' && design ? (
            <Button icon="clipboard" disabled={!!busy} onClick={() => void copyDesign()}>{busy === 'copy' ? 'Copying…' : 'Copy as text'}</Button>
          ) : null}
          <Button variant="primary" icon="share" disabled={!canShare || !!busy} onClick={() => void exportShare()}>
            {busy === 'export' ? 'Packing…' : 'Export .fsc'}
          </Button>
        </>
      }
    >
      <div className="share-dialog">
        <p className="share-lead">
          One self-contained <strong>.fsc</strong> file with the designs, their video files, app version, schema version and a checksum. The other person drops it onto their Library, or uses Import, then confirms.
        </p>
        <Segmented
          full
          ariaLabel="What to share"
          value={tab}
          onChange={(v) => { setTab(v as ShareKind); setError(''); }}
          options={[
            { value: 'design', label: 'Design' },
            { value: 'collection', label: 'Collection' },
            { value: 'playlist', label: 'Playlist' },
          ]}
        />
        <div className="share-pick">
          {tab === 'design' ? (
            app.designs.length === 0 ? (
              <div className="share-empty">No designs yet. Create one in Design Studio, then share it here.</div>
            ) : (
              <Select
                ariaLabel="Design to share"
                value={designId}
                onChange={setDesignId}
                options={app.designs.map((d) => ({ value: d.id, label: `${d.name}${d.origin === 'builtin' ? ' · Preset' : ''}` }))}
              />
            )
          ) : tab === 'collection' ? (
            app.collections.length === 0 ? (
              <div className="share-empty">No collections yet. Group designs with the collection buttons in the Library, then share the whole group.</div>
            ) : (
              <Select
                ariaLabel="Collection to share"
                value={collectionId}
                onChange={setCollectionId}
                options={app.collections.map((c) => ({ value: c.id, label: `${c.name} · ${c.designIds.length} ${c.designIds.length === 1 ? 'design' : 'designs'}` }))}
              />
            )
          ) : app.playlists.length === 0 ? (
            <div className="share-empty">No playlists yet. Create a playlist under Playlists in the Library, add designs, then share it.</div>
          ) : (
            <Select
              ariaLabel="Playlist to share"
              value={playlistId}
              onChange={setPlaylistId}
              options={app.playlists.map((p) => ({ value: p.id, label: `${p.name} · ${p.designIds.length} ${p.designIds.length === 1 ? 'design' : 'designs'}` }))}
            />
          )}
        </div>

        <div className="share-summary">
          <div className="share-summary-icon"><Icon name={tab === 'playlist' ? 'clock' : tab === 'collection' ? 'front' : 'sparkles'} size={18} /></div>
          <div className="share-summary-text">
            <div className="share-summary-title">{tab === 'design' ? design?.name ?? 'No design chosen' : tab === 'collection' ? collection?.name ?? 'No collection chosen' : playlist?.name ?? 'No playlist chosen'}</div>
            <div className="share-summary-sub">
              {!canShare
                ? tab === 'collection' && collection ? 'This collection is empty. Add a design before sharing.' : tab === 'playlist' && playlist ? 'This playlist is empty. Add a design before sharing.' : 'Choose something to share.'
                : tab === 'design'
                  ? `1 design · ${design?.elements.length ?? 0} elements · ${design?.origin === 'builtin' ? 'preset travels as a copy' : design?.origin === 'imported' ? 'imported design' : 'custom design'}`
                  : tab === 'collection' && collection
                    ? `${chosenCount} ${chosenCount === 1 ? 'design' : 'designs'} in collection order · receiver gets a matching collection`
                    : playlist
                      ? `${chosenCount} ${chosenCount === 1 ? 'design' : 'designs'} · ${playlist.shape === 'day' ? 'follows the day' : `rotates every ${playlist.rotateMinutes} min`} · receiver gets a matching playlist`
                      : ''}
            </div>
          </div>
        </div>

        <div className="share-file-row">
          <span className="share-file-label">File name</span>
          <code className="share-file-name">{previewId}</code>
        </div>
        <div className="share-meta-chips" aria-label="Share file details">
          <span className="share-chip"><Icon name="check" size={12} /> App {APP_VERSION}</span>
          <span className="share-chip"><Icon name="check" size={12} /> Schema v{SCHEMA_VERSION}</span>
          <span className="share-chip"><Icon name="check" size={12} /> Format v{SHARE_FORMAT_VERSION}</span>
          <span className="share-chip"><Icon name="check" size={12} /> SHA-256 checksum</span>
        </div>
        {tab === 'design' ? (
          <p className="od-note share-note">Video backgrounds travel inside the file (up to 72 MB). “Copy as text” puts the same .fsc content on the clipboard for a chat or an email.</p>
        ) : (
          <p className="od-note share-note">Video files used by these designs travel inside the file (up to 72 MB). Nothing is uploaded anywhere.</p>
        )}
        {error ? <div className="share-inline-error" role="alert"><Icon name="warning" size={15} /> <span>{error}</span></div> : null}
      </div>
    </Modal>
  );
}

/* ------------------------------ Paste share dialog ------------------------------ */

export function PasteShareDialog({
  open,
  onClose,
  onPreview,
}: {
  open: boolean;
  onClose: () => void;
  onPreview: (text: string, sourceLabel: string, plan: PortableImportPlan) => void;
}) {
  const app = useApp();
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  const preview = (raw: string) => {
    const value = raw.trim();
    if (!value) {
      setError('Paste the shared .fsc text into the box first.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const plan = planPortableImport(value, appStore, { requireShare: true });
      if (!plan.shareKind) throw new Error('This text is not a .fsc share. Copy a design with Share → Copy as text, then paste it here.');
      setText('');
      onPreview(value, 'Clipboard text', plan);
    } catch (e) {
      setError((e as Error).message || 'This text could not be read as a share.');
    } finally {
      setBusy(false);
    }
  };

  const fromClipboard = async () => {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const clip = await readClipboardText();
      setText(clip);
      setStatus('Read from clipboard. Check the preview, then install.');
      preview(clip);
    } catch (e) {
      setError((e as Error).message || 'The clipboard could not be read.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setText('');
    setError('');
    setStatus('');
    setBusy(false);
    // Reading the clipboard needs a user gesture in some browsers, so the dialog offers both.
    const t = window.setTimeout(() => areaRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  return (
    <Modal
      open={open}
      title="Paste a shared design"
      width={600}
      onClose={() => { if (!busy) onClose(); }}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button icon="clipboard" disabled={busy} onClick={() => void fromClipboard()}>{busy ? 'Reading…' : 'Read clipboard'}</Button>
          <Button variant="primary" icon="upload" disabled={busy || !text.trim()} onClick={() => preview(text)}>Preview install</Button>
        </>
      }
    >
      <div className="share-dialog">
        <p className="share-lead">
          Paste the text someone sent you. It stays plain text: Fullscreen Clock checks the format and checksum, then shows a preview before anything is added.
        </p>
        <textarea
          ref={areaRef}
          className="share-paste-box"
          aria-label="Shared design text"
          placeholder="Paste .fsc text here (Ctrl+V)…"
          spellCheck={false}
          value={text}
          onChange={(e) => { setText(e.target.value); setError(''); setStatus(''); }}
          rows={8}
        />
        {status ? <div className="share-inline-ok" role="status"><Icon name="check" size={15} /> <span>{status}</span></div> : null}
        {error ? <div className="share-inline-error" role="alert"><Icon name="warning" size={15} /> <span>{error}</span></div> : null}
        <p className="od-note" style={{ marginBottom: 0 }}>
          If “Read clipboard” is blocked, click in the box and press Ctrl+V, then choose Preview install. Nothing in the text is ever run.
        </p>
      </div>
    </Modal>
  );
}

/* ------------------------------ Install .fsc preview ------------------------------ */

export function ShareInstallDialog({
  plan,
  choices,
  onChoice,
  onCancel,
  onConfirm,
  busy,
  sourceLabel,
}: {
  plan: PortableImportPlan | null;
  choices: Record<number, ImportConflictChoice>;
  onChoice: (index: number, choice: ImportConflictChoice) => void;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
  sourceLabel?: string;
}) {
  if (!plan) return null;
  const kind = plan.shareKind ?? 'design';
  const designs = plan.previewDesigns ?? [];
  const choiceFor = (index: number) => choices[index] ?? 'keep';
  const replacing = plan.items.filter((item) => item.duplicate && choiceFor(item.index) === 'replace').length;
  const keeping = plan.items.filter((item) => item.duplicate && choiceFor(item.index) === 'keep').length;
  const skipping = plan.items.filter((item) => item.duplicate && choiceFor(item.index) === 'skip').length;
  const newCount = plan.items.filter((item) => !item.duplicate).length;
  const installing = newCount + replacing + keeping;
  const playlistEmpty = kind === 'playlist' && plan.playlist && (plan.playlist.designIds?.length ?? 0) === 0;

  return (
    <Modal
      open={!!plan}
      width={760}
      title={kind === 'design' ? 'Install shared design' : kind === 'collection' ? 'Install shared collection' : 'Install shared playlist'}
      onClose={busy ? () => undefined : onCancel}
      footer={
        <>
          <Button onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant="primary" icon="download" disabled={busy || installing === 0 || !!playlistEmpty} onClick={onConfirm}>
            {busy ? 'Installing…' : installing === 0 ? 'Nothing to install' : kind === 'design' ? 'Install design' : `Install ${installing} ${installing === 1 ? 'design' : 'designs'}${kind === 'collection' ? ' + collection' : kind === 'playlist' ? ' + playlist' : ''}`}
          </Button>
        </>
      }
    >
      <div className="share-install">
        <div className="share-install-head">
          <div className="share-provenance">
            <span className="share-kind-badge"><Icon name={kind === 'playlist' ? 'clock' : kind === 'collection' ? 'front' : 'sparkles'} size={13} /> {KIND_LABEL[kind]}</span>
            <span className="share-verified"><Icon name="check" size={12} /> Checksum verified</span>
            <span className="share-chip">App {plan.appVersion ?? 'unknown'}</span>
            <span className="share-chip">Schema v{plan.schemaVersion ?? SCHEMA_VERSION}</span>
          </div>
          <div className="share-install-name">{plan.shareName ?? designs[0]?.name ?? 'Shared file'}</div>
          {sourceLabel ? <div className="share-install-source">From {sourceLabel}</div> : null}
        </div>

        {designs.length > 0 ? (
          <div className={`share-preview-grid ${designs.length === 1 ? 'is-single' : ''}`} aria-label="Preview of shared designs">
            {designs.slice(0, 4).map((d) => (
              <div className="share-preview-card" key={d.id}>
                <div className="share-preview-stage">
                  <SharePreviewImage design={d} />
                </div>
                <div className="share-preview-meta">
                  <span className="share-preview-name">{d.name}</span>
                  <span className="share-preview-sub">{d.elements.length} {d.elements.length === 1 ? 'element' : 'elements'}{d.origin === 'builtin' ? ' · preset copy' : ''}</span>
                </div>
              </div>
            ))}
            {designs.length > 4 ? <div className="share-preview-more">+{designs.length - 4} more</div> : null}
          </div>
        ) : null}

        <div className="share-install-summary">
          {kind === 'playlist' && plan.playlist ? (
            <div className="share-install-line">
              <Icon name="clock" size={14} />
              <span>
                Playlist <strong>{plan.playlist.name}</strong> · {plan.playlist.shape === 'day' ? 'follows the day' : `rotates every ${plan.playlist.rotateMinutes} min`} · {plan.playlist.designIds.length} ordered {plan.playlist.designIds.length === 1 ? 'design' : 'designs'} will be added.
              </span>
            </div>
          ) : kind === 'collection' ? (
            <div className="share-install-line">
              <Icon name="front" size={14} />
              <span>A matching collection will be added or merged by name{plan.collectionCount ? ` (${plan.collectionCount} ${plan.collectionCount === 1 ? 'collection' : 'collections'})` : ''}; existing designs stay untouched.</span>
            </div>
          ) : null}
          <div className="share-install-line">
            <Icon name="package" size={14} />
            <span>
              {plan.items.length} {plan.items.length === 1 ? 'design' : 'designs'} in this share{plan.warnings.length > 0 ? ` · ${plan.warnings.length} ${plan.warnings.length === 1 ? 'note' : 'notes'}` : ''}. Files are treated as data only and nothing is executed.
            </span>
          </div>
        </div>

        {plan.warnings.length > 0 ? (
          <div className="share-warning-list" role="note">
            {plan.warnings.slice(0, 4).map((w, i) => <div key={i}><Icon name="warning" size={13} /> <span>{w}</span></div>)}
          </div>
        ) : null}

        {playlistEmpty ? (
          <div className="share-inline-error" role="alert"><Icon name="warning" size={15} /> <span>This playlist share has no designs to install. Ask for a new export.</span></div>
        ) : null}

        {plan.duplicateCount > 0 ? (
          <div className="share-conflicts">
            <div className="share-conflicts-title"><Icon name="warning" size={14} /> {plan.duplicateCount} {plan.duplicateCount === 1 ? 'name matches' : 'names match'} designs already in your library</div>
            {plan.items.filter((item) => item.duplicate).map((item) => (
              <div className="share-conflict-row" key={item.index}>
                <div className="share-conflict-text">
                  <div className="share-conflict-name">{item.name}</div>
                  <div className="share-conflict-desc">
                    {item.replaceable ? 'Replace keeps its id, collections, displays and saved windows. Keep both adds a renamed copy. Skip leaves your library unchanged.' : 'Same name as a built-in preset. Presets are never replaced; Keep both adds a renamed copy.'}
                  </div>
                </div>
                <Segmented
                  ariaLabel={`Install choice for ${item.name}`}
                  value={choiceFor(item.index)}
                  onChange={(v) => onChoice(item.index, v as ImportConflictChoice)}
                  options={item.replaceable
                    ? [{ value: 'keep', label: 'Keep both' }, { value: 'replace', label: 'Replace' }, { value: 'skip', label: 'Skip' }]
                    : [{ value: 'keep', label: 'Keep both' }, { value: 'skip', label: 'Skip' }]}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="share-all-new"><Icon name="check" size={14} /> No name clashes. {designs.length === 1 ? 'This design' : 'These designs'} will be added as new.</div>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------ Plain error dialog ------------------------------ */

export function ShareErrorDialog({
  error,
  onClose,
}: {
  error: { title: string; message: string; hint?: string } | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={!!error}
      title={error?.title ?? 'This share cannot be installed'}
      width={520}
      onClose={onClose}
      footer={<Button variant="primary" onClick={onClose}>OK</Button>}
    >
      <div className="share-error-dialog">
        <div className="share-error-icon"><Icon name="warning" size={22} /></div>
        <p className="share-error-message">{error?.message}</p>
        <p className="share-error-hint">{error?.hint ?? 'Ask the sender for a fresh .fsc export from Fullscreen Clock 1.11.0 or newer. Nothing was changed in your library.'}</p>
      </div>
    </Modal>
  );
}

/* ------------------------------ Prepare for marketplace ------------------------------ */

function downloadPngBase64(name: string, base64: string) {
  if (typeof document === 'undefined') return;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const blob = new Blob([bytes], { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MarketplacePrepareDialog({ design, onClose }: { design: Design | null; onClose: () => void }) {
  const initial = design ? defaultMarketplaceMeta(design) : null;
  const [meta, setMeta] = useState<MarketplaceMeta>(() => initial ?? { id: '', name: '', version: '1.0.0', author: '', description: '', license: 'MIT', tags: [] });
  const [idTouched, setIdTouched] = useState(false);
  const [tagsText, setTagsText] = useState('');
  const [busy, setBusy] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const [writeError, setWriteError] = useState('');
  const [browserDone, setBrowserDone] = useState(false);

  useEffect(() => {
    if (!design) return;
    const base = defaultMarketplaceMeta(design);
    setMeta(base);
    setIdTouched(false);
    setTagsText('');
    setBusy(false);
    setPath(null);
    setWriteError('');
    setBrowserDone(false);
  }, [design?.id]);

  const built = useMemo(() => {
    if (!design) return null;
    return buildMarketplacePackage(design, { ...meta, tags: tagsText.split(',').map((t) => t.trim()).filter(Boolean) });
  }, [design, meta, tagsText]);

  const preview = useMemo(() => (design ? createDesignPreviewPng(design) : null), [design]);
  const validation = built?.validation ?? { ok: false, errors: ['No design chosen.'] };
  const slugPreviewOk = !!built && built.id === meta.id;
  const canWrite = !!built && validation.ok && !busy;

  const updateName = (value: string) => {
    setMeta((cur) => {
      const next = { ...cur, name: value };
      if (!idTouched) next.id = defaultMarketplaceMeta({ ...design!, name: value }).id;
      return next;
    });
    setPath(null);
    setBrowserDone(false);
  };

  const writePackage = async () => {
    if (!built || !validation.ok) return;
    setBusy(true);
    setWriteError('');
    try {
      const png = createDesignPreviewPng(design!);
      if (!isPngBase64(png.base64)) throw new Error('The preview image could not be made as PNG. Try again.');
      if (isDesktop()) {
        const folder = await writeMarketplacePackage({
          folderName: built.id,
          packageFileName: built.fileName,
          packageJson: built.packageText,
          previewBase64: png.base64,
        });
        if (!folder) throw new Error('The marketplace folder could not be written.');
        setPath(folder);
        toast({ title: 'Marketplace package ready', body: folder, tone: 'success' });
      } else {
        // Browser preview: download the same three parts so the flow can be reviewed without Windows.
        downloadText(built.fileName, built.packageText, 'application/json');
        downloadPngBase64('preview.png', png.base64);
        downloadText('catalog-entry.json', JSON.stringify(built.catalogEntry, null, 2) + '\n', 'application/json');
        setBrowserDone(true);
        toast({ title: 'Marketplace package validated', body: 'The browser preview downloaded the JSON, preview.png and catalog entry. The Windows app writes the folder directly.', tone: 'success' });
      }
    } catch (e) {
      setWriteError((e as Error).message || 'The marketplace package could not be written.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={!!design}
      width={720}
      title="Prepare for marketplace"
      onClose={() => { if (!busy) onClose(); }}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Close</Button>
          <Button variant="primary" icon="package" disabled={!canWrite} onClick={() => void writePackage()}>
            {busy ? 'Writing…' : path ? 'Write again' : isDesktop() ? 'Write submission folder' : 'Download package files'}
          </Button>
        </>
      }
    >
      {design && built ? (
        <div className="mkt-dialog">
          <div className="mkt-dialog-preview">
            <div className="mkt-dialog-shot">
              <img src={`data:image/png;base64,${preview?.base64 ?? ''}`} alt={`Preview of ${design.name}`} />
            </div>
            <div className="mkt-dialog-shot-meta">
              <div><strong>preview.png</strong> · {preview?.width ?? 1200}×{preview?.height ?? 675}</div>
              <div><code>{built.id}/designs/{built.fileName}</code></div>
              <div><code>{built.id}/preview.png</code></div>
              <div><code>{built.id}/catalog-entry.json</code></div>
            </div>
          </div>

          <div className="mkt-form-grid">
            <label className="mkt-field">
              <span>Design name</span>
              <TextInput value={meta.name} onChange={updateName} maxLength={60} ariaLabel="Marketplace design name" />
            </label>
            <label className="mkt-field">
              <span>Package id</span>
              <TextInput
                value={meta.id}
                onChange={(v) => { setIdTouched(true); setMeta((cur) => ({ ...cur, id: v.toLowerCase().replace(/[^a-z0-9-]/g, '-') })); setPath(null); setBrowserDone(false); }}
                maxLength={48}
                ariaLabel="Marketplace package id"
              />
              <small>Lowercase, digits, dashes · saved as designs/{built.id || 'id'}.json</small>
            </label>
            <label className="mkt-field">
              <span>Version</span>
              <TextInput value={meta.version} onChange={(v) => { setMeta((cur) => ({ ...cur, version: v })); setPath(null); setBrowserDone(false); }} maxLength={20} ariaLabel="Marketplace version" />
            </label>
            <label className="mkt-field">
              <span>Author</span>
              <TextInput value={meta.author} onChange={(v) => { setMeta((cur) => ({ ...cur, author: v })); setPath(null); setBrowserDone(false); }} maxLength={60} placeholder="Your name or handle" ariaLabel="Marketplace author" />
            </label>
            <label className="mkt-field">
              <span>License</span>
              <TextInput value={meta.license} onChange={(v) => { setMeta((cur) => ({ ...cur, license: v })); setPath(null); setBrowserDone(false); }} maxLength={40} ariaLabel="Marketplace license" />
            </label>
            <label className="mkt-field">
              <span>Tags</span>
              <TextInput value={tagsText} onChange={(v) => { setTagsText(v); setPath(null); setBrowserDone(false); }} placeholder="minimal, dark, focus (up to 8, comma separated)" ariaLabel="Marketplace tags" />
            </label>
            <label className="mkt-field mkt-field-wide">
              <span>Description</span>
              <textarea
                className="share-paste-box mkt-description"
                rows={2}
                maxLength={300}
                value={meta.description}
                aria-label="Marketplace description"
                onChange={(e) => { setMeta((cur) => ({ ...cur, description: e.target.value })); setPath(null); setBrowserDone(false); }}
              />
              <small>{meta.description.length}/300 characters · the catalog shows this text.</small>
            </label>
          </div>

          <div className={`mkt-check ${validation.ok ? 'is-ok' : 'is-bad'}`} role="status">
            <div className="mkt-check-head">
              <span className="mkt-check-icon"><Icon name={validation.ok ? 'check' : 'warning'} size={16} /></span>
              <div>
                <div className="mkt-check-title">{validation.ok ? 'Validation passed' : `Validation found ${validation.errors.length} ${validation.errors.length === 1 ? 'problem' : 'problems'}`}</div>
                <div className="mkt-check-sub">
                  {validation.ok
                    ? 'Same rules as the marketplace workflow: structure, safe URLs, limits, unique id and name.'
                    : 'Fix these before submitting. Nothing is written until validation passes.'}
                </div>
              </div>
            </div>
            {!validation.ok ? (
              <ul className="mkt-check-errors">
                {validation.errors.slice(0, 8).map((err, i) => <li key={i}>{err}</li>)}
                {validation.errors.length > 8 ? <li>…and {validation.errors.length - 8} more.</li> : null}
              </ul>
            ) : null}
            {validation.ok && !slugPreviewOk ? <div className="mkt-check-warn">Id “{meta.id}” is normalized on write.</div> : null}
          </div>

          {path ? (
            <div className="mkt-result is-ok" role="status">
              <Icon name="check" size={16} />
              <div>
                <div><strong>Submission folder written</strong></div>
                <code>{path}</code>
                <div className="mkt-result-sub">Contains designs/{built.fileName}, preview.png and catalog-entry.json. Copy the folder into the marketplace submissions layout to submit.</div>
              </div>
            </div>
          ) : null}
          {browserDone ? (
            <div className="mkt-result is-ok" role="status">
              <Icon name="check" size={16} />
              <div>
                <div><strong>Preview files downloaded</strong></div>
                <div className="mkt-result-sub">In the Windows app this writes {built.id}/designs/{built.fileName}, {built.id}/preview.png and {built.id}/catalog-entry.json into Documents/FullscreenClock/Marketplace.</div>
              </div>
            </div>
          ) : null}
          {writeError ? <div className="share-inline-error" role="alert"><Icon name="warning" size={15} /> <span>{writeError}</span></div> : null}
          {!isDesktop() ? (
            <p className="od-note" style={{ marginBottom: 0 }}>Browser preview downloads the three files. The Windows app writes the submission folder directly.</p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

export { validateMarketplaceDesignPackage };
