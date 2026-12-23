import { useEffect, useMemo, useState } from 'react';
import { Button, Icon, IconButton, Select, Segmented, TextInput } from '../components/ui';
import { StageSurface } from '../clock/Stage';
import type { DesignPlaylist, PlaylistRotationMinutes } from '../schema/types';
import { appStore, useApp } from '../store/appStore';
import { ROTATE_MINUTES, selectPlaylistDesign, windowMatchesMinute } from '../services/playlist';
import { exportPortableSharePlaylist } from '../services/portable';
import { saveShareFile } from '../services/shareActions';
import { toast } from '../services/notify';

function formatIn(delayMs: number): string {
  const mins = Math.max(1, Math.ceil(delayMs / 60_000));
  return mins === 1 ? 'in 1 min' : `in ${mins} min`;
}

function localTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Library playlist panel: create, rename, order designs, add or remove designs,
 * delete a playlist, and preview the next design. Uses the existing app tokens.
 */
export function PlaylistPanel() {
  const app = useApp();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [addId, setAddId] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [sharing, setSharing] = useState(false);

  const selected = app.playlists.find((p) => p.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedId && !app.playlists.some((p) => p.id === selectedId)) setSelectedId(null);
  }, [app.playlists, selectedId]);

  useEffect(() => {
    setNameDraft(selected?.name ?? '');
  }, [selected?.id, selected?.name]);

  // Refresh the next-design preview while the panel is open in the Library.
  useEffect(() => {
    if (!selected) return;
    setNow(Date.now());
    const iv = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(iv);
  }, [selected?.id]);

  const exists = (id: string) => app.designs.some((d) => d.id === id);
  const selection = useMemo(() => (selected ? selectPlaylistDesign(selected, now, exists) : null), [selected, now, app.designs]);
  const currentDesign = selection ? app.designs.find((d) => d.id === selection.designId) : undefined;
  const nextDesign = selection?.nextDesignId ? app.designs.find((d) => d.id === selection.nextDesignId) : undefined;
  const previewDesign = nextDesign ?? currentDesign;

  const available = app.designs.filter((d) => !selected?.designIds.includes(d.id));

  const createPlaylist = () => {
    const p = appStore.createPlaylist();
    setSelectedId(p.id);
    setAddId('');
  };

  const deletePlaylist = (p: DesignPlaylist) => {
    if (!window.confirm(`Delete playlist “${p.name}”? Displays that use it go back to their normal design.`)) return;
    appStore.deletePlaylist(p.id);
    setSelectedId(null);
  };

  const rename = () => {
    if (!selected || !nameDraft.trim()) return;
    appStore.renamePlaylist(selected.id, nameDraft);
    setNameDraft(nameDraft.trim());
  };

  const addDesign = () => {
    if (!selected || !addId) return;
    if (appStore.addDesignToPlaylist(selected.id, addId)) setAddId('');
  };

  const sharePlaylist = async (p: DesignPlaylist) => {
    if (p.designIds.length === 0) {
      toast({ title: 'Add a design before sharing', body: 'A playlist share needs at least one design.', tone: 'warn' });
      return;
    }
    setSharing(true);
    try {
      const res = await exportPortableSharePlaylist(p, appStore.state.designs);
      const saved = await saveShareFile(res.name, res.text);
      toast({
        title: `Shared ${res.name}`,
        body: `${p.designIds.length} ${p.designIds.length === 1 ? 'design' : 'designs'} in playlist order${res.assetCount ? ` · ${res.assetCount} video file${res.assetCount === 1 ? '' : 's'}` : ''} · ${saved.path ?? `Downloads/${res.name}`}`,
        tone: 'success',
      });
    } catch (e) {
      toast({ title: 'Share failed', body: (e as Error).message || 'The playlist share could not be made.', tone: 'error' });
    } finally {
      setSharing(false);
    }
  };

  return (
    <section className="playlist-panel" aria-label="Design playlists">
      <div className="playlist-head">
        <div className="playlist-head-title">
          <span className="playlist-eyebrow">Playlists</span>
          <span className="playlist-sub">Put several designs on one display and let the clock move through them.</span>
        </div>
        <div className="playlist-chips">
          {app.playlists.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`chip chip-sm ${selectedId === p.id ? 'is-active' : ''}`}
              onClick={() => { setSelectedId(selectedId === p.id ? null : p.id); setAddId(''); }}
            >
              <Icon name="play" size={11} /> {p.name}
              <span style={{ opacity: 0.6 }}>{p.designIds.length}</span>
            </button>
          ))}
          <button type="button" className="chip chip-sm" onClick={createPlaylist}>
            <Icon name="plus" size={12} /> New playlist
          </button>
        </div>
      </div>

      {!selected ? (
        app.playlists.length === 0 ? (
          <div className="playlist-empty">
            <Icon name="clock" size={15} />
            <span>No playlists yet. Make one, add designs, then pick it for a display in Settings → Display.</span>
          </div>
        ) : null
      ) : (
        <div className="playlist-editor">
          <div className="playlist-editor-top">
            <div className="playlist-name-row">
              <TextInput
                value={nameDraft}
                onChange={setNameDraft}
                maxLength={60}
                ariaLabel="Playlist name"
                onKeyDown={(e) => { if (e.key === 'Enter') rename(); }}
              />
              <Button size="sm" onClick={rename} disabled={!nameDraft.trim() || nameDraft.trim() === selected.name}>Rename</Button>
            </div>
            <div className="playlist-top-actions">
              <div className="playlist-shape">
                <Segmented
                  value={selected.shape}
                  onChange={(v) => appStore.updatePlaylist(selected.id, { shape: v as DesignPlaylist['shape'] })}
                  options={[{ value: 'rotate', label: 'Rotate' }, { value: 'day', label: 'Follow the day' }]}
                  ariaLabel="Playlist shape"
                />
                {selected.shape === 'rotate' ? (
                  <Select
                    value={String(selected.rotateMinutes)}
                    onChange={(v) => appStore.updatePlaylist(selected.id, { rotateMinutes: Number(v) as PlaylistRotationMinutes })}
                    options={ROTATE_MINUTES.map((m) => ({ value: String(m), label: `Every ${m} min` }))}
                    ariaLabel="Rotation interval"
                  />
                ) : null}
              </div>
              <Button size="sm" variant="ghost" icon="share" disabled={sharing} onClick={() => void sharePlaylist(selected)} title={selected.designIds.length === 0 ? 'Add a design before sharing this playlist' : 'Share this playlist as one .fsc file with its designs in order'} aria-label={`Share playlist ${selected.name}`}>{sharing ? 'Packing…' : 'Share'}</Button>
              <Button size="sm" variant="ghost" icon="trash" onClick={() => deletePlaylist(selected)} aria-label={`Delete playlist ${selected.name}`}>Delete</Button>
            </div>
          </div>

          <div className="playlist-body">
            <div className="playlist-designs">
              {selected.designIds.length === 0 ? (
                <div className="playlist-empty">
                  <Icon name="plus" size={15} />
                  <span>Add at least one design. One design keeps the display fixed, like a normal design.</span>
                </div>
              ) : (
                <ol className="playlist-list">
                  {selected.designIds.map((designId, index) => {
                    const d = app.designs.find((x) => x.id === designId);
                    const win = selected.dayWindows.find((w) => w.designId === designId);
                    const isNow = selection?.designId === designId;
                    return (
                      <li key={designId} className={`playlist-item ${isNow ? 'is-current' : ''} ${d ? '' : 'is-missing'}`}>
                        <span className="playlist-index">{index + 1}</span>
                        <span className="playlist-item-name">
                          {d ? d.name : 'Deleted design (skipped)'}
                          {isNow && selection?.nextChangeAt ? <span className="badge badge-accent playlist-now-badge">Now</span> : null}
                        </span>
                        {selected.shape === 'day' ? (
                          <span className="playlist-window">
                            <input
                              className="input playlist-time"
                              type="time"
                              value={win?.start ?? '00:00'}
                              aria-label={`Start time for ${d?.name ?? designId}`}
                              onChange={(e) => appStore.setPlaylistDayWindow(selected.id, designId, e.target.value || '00:00', win?.end ?? '00:00')}
                            />
                            <span className="playlist-window-sep">to</span>
                            <input
                              className="input playlist-time"
                              type="time"
                              value={win?.end ?? '23:59'}
                              aria-label={`End time for ${d?.name ?? designId}`}
                              onChange={(e) => appStore.setPlaylistDayWindow(selected.id, designId, win?.start ?? '00:00', e.target.value || '00:00')}
                            />
                            {win && windowMatchesMinute(win, new Date(now).getHours() * 60 + new Date(now).getMinutes()) ? <span className="badge">This window</span> : null}
                          </span>
                        ) : null}
                        <span className="playlist-item-actions">
                          <IconButton label={`Move ${d?.name ?? 'design'} up`} icon="up" size="sm" disabled={index === 0} onClick={() => appStore.movePlaylistDesign(selected.id, designId, -1)} />
                          <IconButton label={`Move ${d?.name ?? 'design'} down`} icon="down" size="sm" disabled={index === selected.designIds.length - 1} onClick={() => appStore.movePlaylistDesign(selected.id, designId, 1)} />
                          <IconButton label={`Remove ${d?.name ?? 'design'} from playlist`} icon="close" size="sm" onClick={() => appStore.removeDesignFromPlaylist(selected.id, designId)} />
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
              <div className="playlist-add-row">
                <Select
                  value={addId}
                  onChange={setAddId}
                  options={[{ value: '', label: available.length ? 'Choose a design to add…' : 'All designs are in this playlist' }, ...available.map((d) => ({ value: d.id, label: d.name }))]}
                  ariaLabel="Design to add to playlist"
                  disabled={available.length === 0}
                />
                <Button size="sm" icon="plus" onClick={addDesign} disabled={!addId}>Add design</Button>
              </div>
            </div>

            <div className="playlist-next" aria-live="polite">
              <div className="playlist-next-label">Next design</div>
              {previewDesign ? (
                <div className="playlist-next-preview">
                  <StageSurface design={previewDesign} settings={app.settings} playing={false} />
                </div>
              ) : null}
              <div className="playlist-next-name">{previewDesign ? previewDesign.name : 'No design yet'}</div>
              <div className="playlist-next-desc">
                {!selection || !currentDesign
                  ? 'Add a design to start the playlist.'
                  : selection.nextChangeAt === null
                    ? 'One design: stays fixed like a normal design.'
                    : nextDesign
                      ? `Now: ${currentDesign.name} · next ${formatIn(selection.nextChangeAt - now)}${selected.shape === 'day' ? ` at ${localTime(selection.nextChangeAt)}` : ''}`
                      : `Now: ${currentDesign.name} · next change ${formatIn(selection.nextChangeAt - now)}`}
              </div>
              {selection && selection.skipped > 0 ? (
                <div className="playlist-next-desc">Deleted designs are skipped automatically ({selection.skipped}).</div>
              ) : null}
              <div className="playlist-next-desc">Assign this playlist to a display in Settings → Display.</div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
