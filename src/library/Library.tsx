import { useDeferredValue, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent } from 'react';
import { Button, Icon, IconButton, Select } from '../components/ui';
import type { Collection, Design } from '../schema/types';
import { downloadText, MAX_PORTABLE_FILE_BYTES, safeFileName } from '../schema/io';
import { exportPortableBundle, exportPortableDesign, exportPortableDesigns, importPortableText, planPortableImport, type ImportConflictChoice, type PortableImportPlan } from '../services/portable';
import { effectiveDesignForMonitor } from '../services/dayNight';
import { appStore, useApp } from '../store/appStore';
import { editorStore } from '../store/editorStore';
import { toast } from '../services/notify';
import { isDesktop, listMonitors, openClockWindow, writeExport, type MonitorInfo } from '../services/desktop';
import { assignmentForMonitor, monitorKey, showPerMonitorUI, upsertSavedWindow } from '../services/monitors';
import { playlistForMonitor } from '../services/playlist';
import {
  applyBulkToCollectionTarget,
  createBulkCollectionTarget,
  dropDesignOnCardTarget,
  dropOnCollectionTarget,
  moveCollectionByDelta,
  moveDesignInCollectionByDelta,
  parseLibDrag,
  type LibDrag,
  type LibraryFeedback,
} from './collectionHelpers';
import { DesignCard } from './DesignCard';
import { VirtualDesignGrid } from './VirtualDesignGrid';
import { LibraryDialogs } from './LibraryDialogs';
import { PlaylistPanel } from './PlaylistPanel';
import { libraryCollectionSections, libraryFamilies, otherLibraryDesigns, shouldShowCollectionSections, visibleLibraryDesigns } from './libraryView';
import {
  backupExportFile,
  defaultExportSelection,
  designSetExportFile,
  importOutcomeToast,
  initialImportChoices,
  singleExportFile,
} from './importHelpers';

interface Props {
  onOpenStudio: (id: string) => void;
  onPresent: (design: Design, monitorId: number | null) => void;
  /** Live display list from the app shell; falls back to one fetch when mounted alone. */
  monitors?: MonitorInfo[];
}

export function Library({ onOpenStudio, onPresent, monitors: monitorsProp }: Props) {
  const app = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites' | string>('all');
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [scrolling, setScrolling] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<number | null>(null);
  const onPageScroll = () => {
    if (scrollTimer.current === null) setScrolling(true);
    if (scrollTimer.current !== null) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      scrollTimer.current = null;
      setScrolling(false);
    }, 140);
  };
  useEffect(() => () => {
    if (scrollTimer.current !== null) window.clearTimeout(scrollTimer.current);
  }, []);
  const [localMonitors, setLocalMonitors] = useState<MonitorInfo[]>([]);
  const monitors = monitorsProp ?? localMonitors;
  const [renameTarget, setRenameTarget] = useState<Design | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Design | null>(null);
  const [collectionTarget, setCollectionTarget] = useState<Design | null>(null);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const [displayTarget, setDisplayTarget] = useState<Design | null>(null);
  const [displayKey, setDisplayKey] = useState('');
  const [displayTone, setDisplayTone] = useState<'auto' | 'dark' | 'light'>('auto');
  const [displayTop, setDisplayTop] = useState(false);
  const [displaySave, setDisplaySave] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportSelected, setExportSelected] = useState<string[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [importPlan, setImportPlan] = useState<PortableImportPlan | null>(null);
  const [importChoices, setImportChoices] = useState<Record<number, ImportConflictChoice>>({});
  const [pendingImportText, setPendingImportText] = useState<string | null>(null);
  const [renameCollectionTarget, setRenameCollectionTarget] = useState<Collection | null>(null);
  const [renameCollectionValue, setRenameCollectionValue] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  // 1.7.0: drag-and-drop ordering plus bulk select for add, move and export.
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dragItem, setDragItem] = useState<LibDrag | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [liveMessage, setLiveMessage] = useState('');
  const [bulkAction, setBulkAction] = useState<'add' | 'move' | null>(null);
  const [bulkNewCollection, setBulkNewCollection] = useState('');

  useEffect(() => {
    if (monitorsProp) return;
    let alive = true;
    listMonitors().then((m) => alive && setLocalMonitors(m)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [monitorsProp]);

  const deferredQuery = useDeferredValue(query);
  const families = useMemo(() => libraryFamilies(app.designs), [app.designs]);

  // A new search, filter or collection starts at the top instead of keeping an old deep scroll position.
  const firstFilterPass = useRef(true);
  useEffect(() => {
    if (firstFilterPass.current) {
      firstFilterPass.current = false;
      return;
    }
    if (pageRef.current) pageRef.current.scrollTop = 0;
  }, [deferredQuery, filter, collectionId]);

  const activeCollection = collectionId ? app.collections.find((x) => x.id === collectionId) ?? null : null;
  const visible = useMemo(
    () => visibleLibraryDesigns(app.designs, app.favorites, deferredQuery, filter, activeCollection),
    [app.designs, app.favorites, deferredQuery, filter, activeCollection]
  );

  const showCollectionSections = shouldShowCollectionSections(collectionId, filter, deferredQuery, app.collections);
  const collectionSections = useMemo(() => libraryCollectionSections(app.collections, app.designs), [app.collections, app.designs]);
  const otherDesigns = useMemo(() => otherLibraryDesigns(app.designs, app.collections), [app.designs, app.collections]);
  const collectionIndex = (id: string) => app.collections.findIndex((c) => c.id === id);

  const toggleSelected = (id: string) => {
    setSelectedIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  const selectShown = (ids: string[]) => {
    setSelectedIds((cur) => [...new Set([...cur, ...ids])]);
    setLiveMessage(`${ids.length} ${ids.length === 1 ? 'design' : 'designs'} selected.`);
  };
  const clearSelection = () => {
    setSelectedIds([]);
    setLiveMessage('Selection cleared.');
  };

  const applyFeedback = (feedback: LibraryFeedback | null) => {
    if (!feedback) return;
    if (feedback.liveMessage) setLiveMessage(feedback.liveMessage);
    if (feedback.toast) toast(feedback.toast);
  };

  // Keyboard and screen-reader equivalents of every collection drag move.
  const moveCollectionBy = (c: Collection, delta: -1 | 1) => {
    const msg = moveCollectionByDelta(app.collections, c, delta);
    if (msg) setLiveMessage(msg);
  };
  const moveDesignInCollection = (collection: Collection, d: Design, delta: -1 | 1) => {
    const msg = moveDesignInCollectionByDelta(collection, d, delta);
    if (msg) setLiveMessage(msg);
  };

  const startDrag = (e: ReactDragEvent, item: LibDrag) => {
    e.stopPropagation();
    setDragItem(item);
    try {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(item));
    } catch {
      /* some browsers restrict dataTransfer in synthetic events */
    }
  };
  const endDrag = () => {
    setDragItem(null);
    setDropTarget(null);
  };
  const readDrag = (e: ReactDragEvent): LibDrag | null => {
    if (dragItem) return dragItem;
    try {
      return parseLibDrag(e.dataTransfer?.getData('text/plain') ?? '');
    } catch {
      return null;
    }
  };

  const dropOnCollection = (e: ReactDragEvent, targetCollectionId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const item = readDrag(e);
    endDrag();
    if (!item) return;
    applyFeedback(dropOnCollectionTarget(item, app.collections, app.designs, targetCollectionId));
  };

  const dropDesignOnCard = (e: ReactDragEvent, targetCollectionId: string, targetDesignId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const item = readDrag(e);
    endDrag();
    if (!item) return;
    applyFeedback(dropDesignOnCardTarget(item, app.collections, app.designs, targetCollectionId, targetDesignId));
  };

  const applyBulkToCollection = (targetId: string, mode: 'add' | 'move') => {
    const feedback = applyBulkToCollectionTarget(targetId, mode, selectedIds);
    if (!feedback) return;
    applyFeedback(feedback);
    setBulkAction(null);
    if ((feedback.changed ?? 0) > 0) setSelectedIds([]);
  };

  const bulkCreateCollection = () => {
    const result = createBulkCollectionTarget(bulkNewCollection, bulkAction, selectedIds, app.collections);
    if (result.feedback) applyFeedback(result.feedback);
    if (!result.created) return;
    setBulkNewCollection('');
    setBulkAction(null);
    if ((result.feedback?.changed ?? 0) > 0) setSelectedIds([]);
  };

  const multiDisplay = showPerMonitorUI(monitors);

  const assignedMonitor = (designId: string): string => {
    const hit = monitors.find((m) => assignmentForMonitor(app.settings.monitors.assignments, m) === designId);
    return hit ? monitorKey(hit) : '';
  };

  const assign = (designId: string, monitorKey: string) => {
    // One design can be assigned to several displays; this picker sets the primary one.
    for (const key of Object.keys(app.settings.monitors.assignments)) {
      if (app.settings.monitors.assignments[key] === designId) appStore.assignMonitor(key, null);
    }
    if (monitorKey) appStore.assignMonitor(monitorKey, designId);
  };

  const presentFromCard = (d: Design) => {
    const key = assignedMonitor(d.id);
    const hit = key ? monitors.find((m) => monitorKey(m) === key) : undefined;
    onPresent(d, hit ? hit.id : null);
  };

  const openDisplayDialog = (d: Design) => {
    const key = assignedMonitor(d.id);
    const override = key ? app.settings.monitors.overrides?.[key] : undefined;
    setDisplayTarget(d);
    setDisplayKey(key);
    setDisplayTone(override?.clockTheme ?? 'auto');
    setDisplayTop(override?.alwaysOnTop ?? false);
    setDisplaySave(false);
  };

  const openOnDisplay = () => {
    const d = displayTarget;
    if (!d) return;
    const monitor = displayKey === '' ? null : monitors.find((m) => monitorKey(m) === displayKey) ?? null;
    const monitorId = monitor ? monitor.id : null;
    const targetMonitor = monitor ?? monitors.find((m) => m.isPrimary) ?? monitors[0];
    let openDesign = d;
    if (targetMonitor) {
      const chosenId = effectiveDesignForMonitor({
        monitor: targetMonitor,
        totalMonitors: monitors.length,
        schedules: app.settings.monitors.dayNight,
        assignments: app.settings.monitors.assignments,
        defaultDesignId: app.settings.defaultDesignId,
        requestedDesignId: d.id,
        now: Date.now(),
        designExists: (id) => !!appStore.getDesign(id),
        playlists: app.settings.monitors.playlists,
        playlistList: app.playlists,
      });
      const chosen = chosenId ? appStore.getDesign(chosenId) : null;
      if (chosen) openDesign = chosen;
    }
    if (displaySave) {
      const savedWindow = {
        id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `win-${Date.now()}`,
        designId: d.id,
        monitorKey: monitor ? monitorKey(monitor) : null,
        alwaysOnTop: displayTop,
        clockTheme: displayTone,
      };
      const saved = upsertSavedWindow(monitors, app.settings.windows.saved, savedWindow);
      appStore.updateSettings({ windows: { ...app.settings.windows, saved } });
      toast({ title: 'Clock window saved', body: `${openDesign.name} · ${monitor ? monitor.name : 'Primary display'}`, tone: 'success' });
    }
    setDisplayTarget(null);
    if (isDesktop()) {
      void openClockWindow(openDesign.id, monitorId, null, displayTone === 'auto' ? null : displayTone, displayTop).then((label) => {
        if (label) {
          toast({ title: 'Clock window opened', body: `${openDesign.name}${monitor ? ` · ${monitor.name}` : ''}`, tone: 'success' });
        } else {
          toast({ title: 'Could not open the clock window', body: 'Try again, or pick another display.', tone: 'error' });
        }
      });
      return;
    }
    onPresent(openDesign, monitorId);
  };

  const saveExport = async (name: string, text: string, okTitle: string, okBody: string) => {
    if (isDesktop()) {
      const path = await writeExport(name, text);
      if (path) {
        toast({ title: okTitle, body: path, tone: 'success' });
        return;
      }
    }
    downloadText(name, text);
    toast({ title: okTitle, body: okBody, tone: 'success' });
  };

  const exportOne = async (d: Design) => {
    try {
      const { text, assetCount } = await exportPortableDesign(d);
      const { name, body } = singleExportFile(d, assetCount);
      await saveExport(name, text, 'Design exported', body);
    } catch (e) {
      toast({ title: 'Export failed', body: (e as Error).message, tone: 'error' });
    }
  };

  const exportAll = async () => {
    try {
      const { text, assetCount } = await exportPortableBundle(app.designs.filter((d) => d.origin !== 'builtin'), {
        alarms: app.alarms,
        collections: app.collections,
        settings: { ...app.settings, shortcuts: app.settings.shortcuts },
      });
      const { name, body } = backupExportFile(assetCount);
      await saveExport(name, text, 'Backup exported', body);
    } catch (e) {
      toast({ title: 'Export failed', body: (e as Error).message, tone: 'error' });
    }
  };

  const openExportSet = () => {
    // Preselect custom/imported designs; presets can still be ticked.
    setExportSelected(defaultExportSelection(app.designs));
    setExportOpen(true);
  };

  const exportSet = async () => {
    const chosen = app.designs.filter((d) => exportSelected.includes(d.id));
    if (chosen.length === 0) {
      toast({ title: 'Choose at least one design', body: 'Tick the designs you want to put in the portable file.', tone: 'warn' });
      return;
    }
    setExportBusy(true);
    try {
      const { text, assetCount } = await exportPortableDesigns(chosen);
      const { name, body } = designSetExportFile(chosen, assetCount);
      await saveExport(name, text, 'Designs exported', body);
      setExportOpen(false);
    } catch (e) {
      toast({ title: 'Export failed', body: (e as Error).message, tone: 'error' });
    } finally {
      setExportBusy(false);
    }
  };

  const onImportFile = async (file: File | null) => {
    if (!file) return;
    setImportBusy(true);
    try {
      if (file.size > MAX_PORTABLE_FILE_BYTES) throw new Error('File is too large (max 72 MB).');
      const text = await file.text();
      const plan = planPortableImport(text, appStore);
      setPendingImportText(text);
      setImportChoices(initialImportChoices(plan));
      setImportPlan(plan);
    } catch (e) {
      toast({ title: 'Import failed', body: (e as Error).message, tone: 'error' });
    } finally {
      setImportBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!pendingImportText || !importPlan) return;
    setImportBusy(true);
    try {
      const outcome = await importPortableText(pendingImportText, appStore, { choices: importChoices });
      toast(importOutcomeToast(outcome));
      setImportPlan(null);
      setPendingImportText(null);
      setImportChoices({});
      setFilter('all');
      setCollectionId(null);
    } catch (e) {
      toast({ title: 'Import failed', body: (e as Error).message, tone: 'error' });
    } finally {
      setImportBusy(false);
    }
  };

  const collectionDropProps = (id: string) => ({
    onDragOver: (e: ReactDragEvent) => {
      if (!dragItem) return;
      e.preventDefault();
      setDropTarget(`collection:${id}`);
    },
    onDragLeave: (e: ReactDragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setDropTarget((prev) => (prev === `collection:${id}` ? null : prev));
      }
    },
    onDrop: (e: ReactDragEvent) => dropOnCollection(e, id),
  });

  const dragOverCard = (e: ReactDragEvent, d: Design, collection?: Collection) => {
    if (!collection || dragItem?.kind !== 'design' || dragItem.id === d.id) return;
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(`design:${d.id}`);
  };

  /** One card renderer, used by flat grids, collection sections and the other-designs section. */
  const renderDesignCard = (d: Design, collection?: Collection) => (
    <DesignCard
      key={d.id}
      design={d}
      collection={collection}
      scrolling={scrolling}
      isFav={app.favorites.includes(d.id)}
      assigned={assignedMonitor(d.id)}
      isSelected={selectedIds.includes(d.id)}
      canDrag={!!collection || app.collections.length > 0}
      dragging={dragItem?.kind === 'design' && dragItem.id === d.id}
      cardDrop={dropTarget === `design:${d.id}`}
      multiDisplay={multiDisplay}
      monitors={monitors}
      collectionIndex={collection ? collection.designIds.indexOf(d.id) : -1}
      onOpenStudio={onOpenStudio}
      onPresent={presentFromCard}
      onOpenDisplay={openDisplayDialog}
      onExportOne={(design) => void exportOne(design)}
      onRename={(design) => { setRenameTarget(design); setRenameValue(design.name); }}
      onDelete={setDeleteTarget}
      onAddToCollection={setCollectionTarget}
      onToggleSelected={toggleSelected}
      onMoveInCollection={moveDesignInCollection}
      onAssign={assign}
      onDragStart={startDrag}
      onDragEnd={endDrag}
      onDragOverCard={dragOverCard}
      onDropCard={(e, design, target) => { if (target) dropDesignOnCard(e, target.id, design.id); }}
    />
  );

  const collectionSectionHeader = (c: Collection, count: number) => {
    const idx = collectionIndex(c.id);
    return (
      <div className="collection-section-head">
        <div className="collection-section-title">
          <span
            className="collection-drag-handle"
            draggable
            aria-hidden="true"
            title="Drag to reorder this collection. Keyboard: use Move collection up or Move collection down."
            onDragStart={(e) => startDrag(e, { kind: 'collection', id: c.id })}
            onDragEnd={endDrag}
          >
            <Icon name="drag" size={15} />
          </span>
          <h3>{c.name}</h3>
          <span>{count} {count === 1 ? 'design' : 'designs'}</span>
        </div>
        <div className="collection-section-actions">
          <IconButton label={`Move collection ${c.name} up`} icon="up" size="sm" disabled={idx <= 0} onClick={() => moveCollectionBy(c, -1)} />
          <IconButton label={`Move collection ${c.name} down`} icon="down" size="sm" disabled={idx < 0 || idx >= app.collections.length - 1} onClick={() => moveCollectionBy(c, 1)} />
          <IconButton label={`Rename collection ${c.name}`} icon="edit" size="sm" onClick={() => { setRenameCollectionTarget(c); setRenameCollectionValue(c.name); }} />
          <IconButton label={`Delete collection ${c.name}`} icon="trash" size="sm" variant="ghost" onClick={() => { if (window.confirm(`Delete the collection “${c.name}”? Designs stay in the library.`)) { appStore.deleteCollection(c.id); if (collectionId === c.id) setCollectionId(null); } }} />
        </div>
      </div>
    );
  };

  return (
    <div ref={pageRef} className={`page ${scrolling ? 'is-scrolling' : ''}`} onScroll={onPageScroll}>
      <div className="page-head">
        <div>
          <div className="page-eyebrow"><Icon name="sparkles" size={13} /> Local design library</div>
          <h1 className="page-title">Make every screen a clock.</h1>
          <p className="page-sub">Twelve art-directed presets, ready to use or remix. Open one in Design Studio, present it fullscreen, or build your own from a blank canvas. Everything stays on this device.</p>
        </div>
        <div className="page-actions">
          <Button icon="upload" disabled={importBusy} onClick={() => importRef.current?.click()} title="Import one design, a set of designs or a backup file. Up to 200 designs at a time; video files travel inside the file.">{importBusy ? 'Importing…' : 'Import'}</Button>
          <Button icon="download" onClick={openExportSet} title="Export a chosen set of designs as one portable file">Export set…</Button>
          <Button icon="download" onClick={() => void exportAll()}>Export backup</Button>
          <Button variant="primary" icon="plus" onClick={() => {
            const d = appStore.createBlankDesign('Untitled Design');
            if (d) onOpenStudio(d.id);
          }}>New design</Button>
          <input ref={importRef} type="file" accept=".json,application/json" hidden onChange={(e) => { void onImportFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
        </div>
      </div>

      <div className="lib-toolbar">
        <div className="search">
          <Icon name="search" size={15} />
          <input className="input" type="search" placeholder="Search designs…" value={query} aria-label="Search designs" onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="chips" role="group" aria-label="Filter designs">
          <button type="button" className={`chip ${filter === 'all' ? 'is-active' : ''}`} onClick={() => { setFilter('all'); setCollectionId(null); }}>All <span style={{ opacity: 0.55 }}>{app.designs.length}</span></button>
          <button type="button" className={`chip ${filter === 'favorites' ? 'is-active' : ''}`} onClick={() => { setFilter('favorites'); setCollectionId(null); }}>
            <Icon name="star" size={12} filled={filter === 'favorites'} /> Favorites
          </button>
          <span className="chips-sep" />
          {families.map((f) => (
            <button type="button" key={f} className={`chip ${filter === f ? 'is-active' : ''}`} onClick={() => { setFilter(f); setCollectionId(null); }}>{f}</button>
          ))}
        </div>
      </div>

      <div className="bulk-bar" role="toolbar" aria-label="Bulk selection and actions">
        <Button size="sm" icon="check" onClick={() => selectShown(visible.map((d) => d.id))} disabled={visible.length === 0}>Select shown</Button>
        {selectedIds.length > 0 ? (
          <>
            <span className="bulk-count" role="status">{selectedIds.length} selected</span>
            <Button size="sm" icon="front" onClick={() => setBulkAction('add')}>Add to collection…</Button>
            <Button size="sm" icon="front" onClick={() => setBulkAction('move')}>Move to collection…</Button>
            <Button size="sm" icon="download" onClick={() => { setExportSelected([...selectedIds]); setExportOpen(true); }}>Export selected</Button>
            <Button size="sm" variant="ghost" onClick={clearSelection}>Clear</Button>
          </>
        ) : (
          <span className="bulk-hint">Tick designs to add, move or export several at once. Drag cards or collection handles to reorder; every move also has buttons for keyboard and screen readers.</span>
        )}
        <span className="sr-only" role="status" aria-live="polite">{liveMessage}</span>
      </div>

      <PlaylistPanel />

      <div className="collections-row">
        <span style={{ fontSize: '0.7rem', color: 'var(--text-3)', letterSpacing: '0.14em', textTransform: 'uppercase', fontWeight: 700 }}>Collections</span>
        {app.collections.map((c) => (
          <button type="button" key={c.id} className={`chip chip-sm ${collectionId === c.id ? 'is-active' : ''}`} onClick={() => setCollectionId(collectionId === c.id ? null : c.id)}>
            {c.name} <span style={{ opacity: 0.6 }}>{c.designIds.length}</span>
          </button>
        ))}
        <button type="button" className="chip chip-sm" onClick={() => { setNewCollectionName(''); setNewCollectionOpen(true); }}>
          <Icon name="plus" size={12} /> New collection
        </button>
        {collectionId ? (
          <button type="button" className="chip chip-sm" onClick={() => { if (window.confirm('Delete this collection? Designs stay in the library.')) { appStore.deleteCollection(collectionId); setCollectionId(null); } }}>
            <Icon name="trash" size={12} /> Delete collection
          </button>
        ) : null}
      </div>

      {showCollectionSections ? (
        <>
          {collectionSections.map(({ collection: c, designs }) => (
            <section
              className={`collection-section ${dropTarget === `collection:${c.id}` ? 'is-drop-target' : ''} ${dragItem?.kind === 'collection' && dragItem.id === c.id ? 'is-dragging' : ''}`}
              key={c.id}
              aria-label={`Collection ${c.name}`}
              {...collectionDropProps(c.id)}
            >
              {collectionSectionHeader(c, designs.length)}
              {designs.length === 0 ? (
                <div className="hint-box collection-empty">
                  <Icon name="front" size={15} />
                  <div>No designs in this collection yet. Use “Add to collection” on any design card, or move one here from another collection.</div>
                </div>
              ) : (
                <VirtualDesignGrid designs={designs} renderCard={(d) => renderDesignCard(d, c)} />
              )}
            </section>
          ))}
          {otherDesigns.length > 0 ? (
            <section className="collection-section" aria-label="Other designs">
              <div className="collection-section-head">
                <div className="collection-section-title">
                  <h3>Other designs</h3>
                  <span>{otherDesigns.length} {otherDesigns.length === 1 ? 'design' : 'designs'} not in a collection</span>
                </div>
              </div>
              <VirtualDesignGrid designs={otherDesigns} renderCard={(d) => renderDesignCard(d)} />
            </section>
          ) : null}
        </>
      ) : activeCollection ? (
        <section
          className={`collection-section ${dropTarget === `collection:${activeCollection.id}` ? 'is-drop-target' : ''}`}
          aria-label={`Collection ${activeCollection.name}`}
          {...collectionDropProps(activeCollection.id)}
        >
          {collectionSectionHeader(activeCollection, visible.length)}
          {visible.length === 0 ? (
            <div className="empty-state">
              <Icon name="front" size={26} />
              <h4>{query.trim() ? 'No designs match' : `No designs in ${activeCollection.name} yet`}</h4>
              <p>{query.trim() ? 'Try a different search, or clear the search to see the collection.' : 'Add designs to this collection with the icon in each card footer, or move them here from another collection.'}</p>
              {query.trim() ? <Button onClick={() => setQuery('')}>Clear search</Button> : null}
            </div>
          ) : (
            <VirtualDesignGrid designs={visible} renderCard={(d) => renderDesignCard(d, activeCollection)} />
          )}
        </section>
      ) : visible.length > 0 ? (
        <VirtualDesignGrid designs={visible} renderCard={(d) => renderDesignCard(d)} />
      ) : (
        <div className="design-grid">
          <div className="empty-state">
            <Icon name="search" size={26} />
            <h4>{query.trim() || filter !== 'all' || collectionId ? 'No designs match' : 'No designs yet'}</h4>
            <p>{query.trim() || filter !== 'all' || collectionId ? 'Try a different search or filter. You can also create a blank design or import one.' : 'Create a blank design or import one to get started.'}</p>
            <Button variant="primary" icon="plus" onClick={() => { const d = appStore.createBlankDesign('Untitled Design'); if (d) onOpenStudio(d.id); }}>New design</Button>
          </div>
        </div>
      )}

      {multiDisplay ? (
        <div style={{ marginTop: '1.6rem' }} className="hint-box">
          <Icon name="monitor" size={15} />
          <div>
            {isDesktop()
              ? 'Multi-monitor: assign a design to a display with the picker on each card. Presets are always built-in and never overwritten. Pressing Present opens a borderless fullscreen clock on the assigned display.'
              : `Preview displays (${monitors.length}) are on with ?previewDisplays. A preview display presents in this window. Real multi-monitor fullscreen runs in the Windows app.`}
          </div>
        </div>
      ) : null}

      <LibraryDialogs
        app={app}
        monitors={monitors}
        renameTarget={renameTarget}
        renameValue={renameValue}
        setRenameTarget={setRenameTarget}
        setRenameValue={setRenameValue}
        deleteTarget={deleteTarget}
        setDeleteTarget={setDeleteTarget}
        bulkAction={bulkAction}
        setBulkAction={setBulkAction}
        selectedIds={selectedIds}
        applyBulkToCollection={applyBulkToCollection}
        bulkNewCollection={bulkNewCollection}
        setBulkNewCollection={setBulkNewCollection}
        bulkCreateCollection={bulkCreateCollection}
        collectionTarget={collectionTarget}
        setCollectionTarget={setCollectionTarget}
        newCollectionName={newCollectionName}
        setNewCollectionName={setNewCollectionName}
        displayTarget={displayTarget}
        setDisplayTarget={setDisplayTarget}
        openOnDisplay={openOnDisplay}
        displayKey={displayKey}
        setDisplayKey={setDisplayKey}
        displayTone={displayTone}
        setDisplayTone={setDisplayTone}
        displayTop={displayTop}
        setDisplayTop={setDisplayTop}
        displaySave={displaySave}
        setDisplaySave={setDisplaySave}
        exportOpen={exportOpen}
        setExportOpen={setExportOpen}
        exportBusy={exportBusy}
        exportSelected={exportSelected}
        setExportSelected={setExportSelected}
        exportSet={exportSet}
        importPlan={importPlan}
        importChoices={importChoices}
        setImportChoices={setImportChoices}
        importBusy={importBusy}
        setImportPlan={setImportPlan}
        setPendingImportText={setPendingImportText}
        confirmImport={confirmImport}
        renameCollectionTarget={renameCollectionTarget}
        setRenameCollectionTarget={setRenameCollectionTarget}
        renameCollectionValue={renameCollectionValue}
        setRenameCollectionValue={setRenameCollectionValue}
        newCollectionOpen={newCollectionOpen}
        setNewCollectionOpen={setNewCollectionOpen}
        setCollectionId={setCollectionId}
      />
    </div>
  );
}

export function openDesignInStudio(id: string): boolean {
  const d = appStore.getDesign(id);
  if (!d) return false;
  editorStore.open(d);
  return true;
}

export { Select };
