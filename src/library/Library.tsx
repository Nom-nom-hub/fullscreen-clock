import { useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type ReactNode } from 'react';
import { StageSurface } from '../clock/Stage';
import { Button, Icon, IconButton, Modal, Segmented, Select, TextInput, Toggle } from '../components/ui';
import type { Collection, Design } from '../schema/types';
import { downloadText, MAX_PORTABLE_FILE_BYTES, safeFileName } from '../schema/io';
import { exportPortableBundle, exportPortableDesign, exportPortableDesigns, importPortableText, planPortableImport, type ImportConflictChoice, type PortableImportPlan } from '../services/portable';
import { effectiveDesignForMonitor } from '../services/dayNight';
import { ImportPreviewModal } from '../components/ImportPreviewModal';
import { appStore, useApp } from '../store/appStore';
import { editorStore } from '../store/editorStore';
import { toast } from '../services/notify';
import { isDesktop, listMonitors, openClockWindow, writeExport, type MonitorInfo } from '../services/desktop';
import { assignmentForMonitor, monitorKey, showPerMonitorUI } from '../services/monitors';
import { designOwnHourCycles, hourCycleLabel } from '../clock/hourCycle';

interface Props {
  onOpenStudio: (id: string) => void;
  onPresent: (design: Design, monitorId: number | null) => void;
  /** Live display list from the app shell; falls back to one fetch when mounted alone. */
  monitors?: MonitorInfo[];
}

type LibDrag = { kind: 'collection'; id: string } | { kind: 'design'; id: string; collectionId: string | null };

/** Pauses a card's clock preview while it is offscreen or while the grid is being scrolled. */
function CardPreview({ design, scrolling, children }: { design: Design; scrolling: boolean; children: ReactNode }) {
  const app = useApp();
  const ownBadge = designOwnHourCycles(design).formats.map(hourCycleLabel).join('/');
  const holderRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (rows) => setVisible(rows.some((r) => r.isIntersecting)),
      { rootMargin: '160px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={holderRef} className="design-card-preview">
      <StageSurface design={design} settings={app.settings} playing={visible && !scrolling} />
      <span className="design-card-badge">
        {design.origin === 'builtin' ? 'Preset' : design.origin === 'imported' ? 'Imported' : 'My design'}
        {ownBadge ? ` · Own ${ownBadge} format` : ''}
      </span>
      {children}
    </div>
  );
}

export function Library({ onOpenStudio, onPresent, monitors: monitorsProp }: Props) {
  const app = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'favorites' | string>('all');
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [scrolling, setScrolling] = useState(false);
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

  const families = useMemo(() => {
    const seen: string[] = [];
    app.designs.forEach((d) => {
      const f = d.origin === 'user' || d.origin === 'imported' ? 'My Designs' : d.family;
      if (!seen.includes(f)) seen.push(f);
    });
    return seen;
  }, [app.designs]);

  const activeCollection = collectionId ? app.collections.find((x) => x.id === collectionId) ?? null : null;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (d: Design) => {
      if (filter === 'favorites' && !app.favorites.includes(d.id)) return false;
      if (filter !== 'all' && filter !== 'favorites') {
        const fam = d.origin === 'user' || d.origin === 'imported' ? 'My Designs' : d.family;
        if (fam !== filter) return false;
      }
      if (q && !`${d.name} ${d.family} ${d.description}`.toLowerCase().includes(q)) return false;
      return true;
    };
    if (activeCollection) {
      // A selected collection keeps the chosen order of its designs.
      return activeCollection.designIds
        .map((id) => app.designs.find((d) => d.id === id))
        .filter((d): d is Design => !!d && matches(d));
    }
    return app.designs.filter(matches);
  }, [app.designs, app.favorites, query, filter, activeCollection]);

  const showCollectionSections = !collectionId && filter === 'all' && !query.trim() && app.collections.length > 0;
  const collectionSections = useMemo(() => app.collections.map((c) => ({
    collection: c,
    designs: c.designIds.map((id) => app.designs.find((d) => d.id === id)).filter((d): d is Design => !!d),
  })), [app.collections, app.designs]);
  const groupedIds = useMemo(() => new Set(app.collections.flatMap((c) => c.designIds)), [app.collections]);
  const otherDesigns = useMemo(() => app.designs.filter((d) => !groupedIds.has(d.id)), [app.designs, groupedIds]);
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

  // Keyboard and screen-reader equivalents of every collection drag move.
  const moveCollectionBy = (c: Collection, delta: -1 | 1) => {
    const from = collectionIndex(c.id);
    if (!appStore.reorderCollection(c.id, delta)) return;
    setLiveMessage(`Moved collection ${c.name} to position ${Math.max(1, from + delta + 1)} of ${app.collections.length}.`);
  };
  const moveDesignInCollection = (collection: Collection, d: Design, delta: -1 | 1) => {
    const from = collection.designIds.indexOf(d.id);
    if (!appStore.reorderCollectionDesign(collection.id, d.id, delta)) return;
    setLiveMessage(`Moved ${d.name} to position ${Math.max(1, from + delta + 1)} of ${collection.designIds.length} in ${collection.name}.`);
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
      const raw = e.dataTransfer?.getData('text/plain');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as LibDrag;
      return parsed && (parsed.kind === 'collection' || parsed.kind === 'design') ? parsed : null;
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
    const target = app.collections.find((c) => c.id === targetCollectionId);
    if (!target) return;
    if (item.kind === 'collection') {
      const targetIndex = collectionIndex(targetCollectionId);
      if (item.id !== targetCollectionId && appStore.moveCollectionTo(item.id, targetIndex)) {
        const moved = app.collections.find((c) => c.id === item.id);
        const msg = `Moved collection ${moved?.name ?? item.id} to position ${targetIndex + 1} of ${app.collections.length}.`;
        setLiveMessage(msg);
        toast({ title: 'Collection moved', body: msg, tone: 'success' });
      }
      return;
    }
    const design = app.designs.find((d) => d.id === item.id);
    if (!design) return;
    if (item.collectionId === targetCollectionId) return;
    if (item.collectionId) {
      // Dragging into another collection moves the design out of every other collection.
      const moved = appStore.applyDesignsToCollection(targetCollectionId, [item.id], 'move');
      if (moved > 0) {
        const msg = `Moved ${design.name} to the end of ${target.name}.`;
        setLiveMessage(msg);
        toast({ title: 'Moved to collection', body: `${design.name} · ${target.name}`, tone: 'success' });
      }
    } else if (appStore.addToCollection(targetCollectionId, item.id)) {
      const msg = `Added ${design.name} to the end of ${target.name}.`;
      setLiveMessage(msg);
      toast({ title: 'Added to collection', body: `${design.name} · ${target.name}`, tone: 'success' });
    }
  };

  const dropDesignOnCard = (e: ReactDragEvent, targetCollectionId: string, targetDesignId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const item = readDrag(e);
    endDrag();
    if (!item || item.kind !== 'design' || item.id === targetDesignId) return;
    const collection = app.collections.find((c) => c.id === targetCollectionId);
    const design = app.designs.find((d) => d.id === item.id);
    if (!collection || !design) return;
    if (item.collectionId === targetCollectionId) {
      const fromIndex = collection.designIds.indexOf(item.id);
      const targetIndex = collection.designIds.indexOf(targetDesignId);
      if (targetIndex < 0 || fromIndex < 0) return;
      // Dropping onto a card places the dragged design before that card, also when dragged downward.
      const insertIndex = fromIndex < targetIndex ? targetIndex - 1 : targetIndex;
      if (appStore.moveCollectionDesignTo(targetCollectionId, item.id, insertIndex)) {
        const msg = `Moved ${design.name} to position ${insertIndex + 1} of ${collection.designIds.length} in ${collection.name}.`;
        setLiveMessage(msg);
      }
    } else if (item.collectionId) {
      if (appStore.applyDesignsToCollection(targetCollectionId, [item.id], 'move') > 0) {
        const msg = `Moved ${design.name} into ${collection.name}.`;
        setLiveMessage(msg);
        toast({ title: 'Moved to collection', body: `${design.name} · ${collection.name}`, tone: 'success' });
      }
    } else if (appStore.addToCollection(targetCollectionId, item.id)) {
      const msg = `Added ${design.name} to ${collection.name}.`;
      setLiveMessage(msg);
      toast({ title: 'Added to collection', body: `${design.name} · ${collection.name}`, tone: 'success' });
    }
  };

  const applyBulkToCollection = (targetId: string, mode: 'add' | 'move') => {
    // Read the store directly: a collection created in this same handler is not in this render's `app.collections` yet.
    const target = appStore.state.collections.find((c) => c.id === targetId);
    if (!target || selectedIds.length === 0) return;
    const changed = appStore.applyDesignsToCollection(targetId, selectedIds, mode);
    const verb = mode === 'add' ? 'Added' : 'Moved';
    const msg = changed > 0
      ? `${verb} ${selectedIds.length} ${selectedIds.length === 1 ? 'design' : 'designs'} ${mode === 'add' ? 'to' : 'into'} ${target.name}.`
      : `No ${mode === 'add' ? 'new designs to add to' : 'designs to move into'} ${target.name}.`;
    setLiveMessage(msg);
    toast({ title: mode === 'add' ? 'Added to collection' : 'Moved to collection', body: `${changed > 0 ? `${selectedIds.length} selected` : 'No change'} · ${target.name}`, tone: changed > 0 ? 'success' : 'info' });
    setBulkAction(null);
    if (changed > 0) setSelectedIds([]);
  };

  const bulkCreateCollection = () => {
    const name = bulkNewCollection.trim();
    if (!name || selectedIds.length === 0) return;
    const existing = app.collections.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
    if (existing) {
      toast({ title: 'That name is already used', body: 'Pick the existing collection from the list.', tone: 'warn' });
      return;
    }
    const c = appStore.createCollection(name);
    applyBulkToCollection(c.id, bulkAction === 'move' ? 'move' : 'add');
    setBulkNewCollection('');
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
      const saved = app.settings.windows.saved.filter(
        (w) => !(w.designId === savedWindow.designId && w.monitorKey === savedWindow.monitorKey),
      );
      appStore.updateSettings({ windows: { ...app.settings.windows, saved: [...saved, savedWindow] } });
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
      const name = safeFileName(d.name, 'json');
      await saveExport(name, text, 'Design exported', `${name} downloaded${assetCount ? ` · ${assetCount} video ${assetCount === 1 ? 'file' : 'files'} included` : ''}`);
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
      const name = safeFileName('fullscreen-clock-backup', 'json');
      await saveExport(name, text, 'Backup exported', `Your designs, alarms and settings are in one file${assetCount ? `, with ${assetCount} video ${assetCount === 1 ? 'file' : 'files'}` : ''}.`);
    } catch (e) {
      toast({ title: 'Export failed', body: (e as Error).message, tone: 'error' });
    }
  };

  const openExportSet = () => {
    // Preselect custom/imported designs; presets can still be ticked.
    setExportSelected(app.designs.filter((d) => d.origin !== 'builtin').map((d) => d.id));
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
      const name = safeFileName(chosen.length === 1 ? chosen[0].name : `fullscreen-clock-designs-${chosen.length}`, 'json');
      await saveExport(name, text, 'Designs exported', `${chosen.length} ${chosen.length === 1 ? 'design' : 'designs'} in one file${assetCount ? `, with ${assetCount} video ${assetCount === 1 ? 'file' : 'files'}` : ''}.`);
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
      const initial: Record<number, ImportConflictChoice> = {};
      for (const item of plan.items) if (item.duplicate) initial[item.index] = 'keep';
      setPendingImportText(text);
      setImportChoices(initial);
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
      const names = [...outcome.replaced, ...outcome.added].map((d) => d.name).join(', ');
      const parts: string[] = [`${outcome.added.length} added`];
      if (outcome.replaced.length) parts.push(`${outcome.replaced.length} replaced`);
      if (outcome.skipped) parts.push(`${outcome.skipped} skipped`);
      const body = `${names}${outcome.warnings.length ? ` · ${outcome.warnings[0]}` : ''}${outcome.skipped ? ` · ${parts.join(', ')}` : outcome.replaced.length ? ` · ${parts.join(', ')}` : ''}${outcome.settingsRestored ? ' · settings restored' : ''}`;
      toast({
        title: outcome.importedCount === 0
          ? 'Nothing imported'
          : `Imported ${outcome.importedCount} ${outcome.importedCount === 1 ? 'design' : 'designs'}`,
        body,
        tone: outcome.importedCount === 0 ? 'info' : 'success',
      });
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

  /** One card renderer, used by flat grids, collection sections and the other-designs section. */
  const renderDesignCard = (d: Design, collection?: Collection) => {
    const isFav = app.favorites.includes(d.id);
    const isBuiltin = d.origin === 'builtin';
    const assigned = assignedMonitor(d.id);
    const inCollectionIndex = collection ? collection.designIds.indexOf(d.id) : -1;
    const isSelected = selectedIds.includes(d.id);
    const canDrag = !!collection || app.collections.length > 0;
    const dragging = dragItem?.kind === 'design' && dragItem.id === d.id;
    const cardDrop = dropTarget === `design:${d.id}`;
    return (
      <div
        key={d.id}
        className={`design-card ${isSelected ? 'is-selected' : ''} ${dragging ? 'is-dragging' : ''} ${cardDrop ? 'is-drop-target' : ''}`}
        role="group"
        aria-label={`${d.name} design`}
        draggable={canDrag}
        onDragStart={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('button,input,select,label,textarea,a')) {
            e.preventDefault();
            return;
          }
          startDrag(e, { kind: 'design', id: d.id, collectionId: collection?.id ?? null });
        }}
        onDragEnd={endDrag}
        onDragOver={(e) => {
          if (!collection || dragItem?.kind !== 'design' || dragItem.id === d.id) return;
          e.preventDefault();
          e.stopPropagation();
          setDropTarget(`design:${d.id}`);
        }}
        onDrop={(e) => {
          if (collection) dropDesignOnCard(e, collection.id, d.id);
        }}
        onClick={() => onOpenStudio(d.id)}
      >
        <label className="design-card-select" onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={isSelected}
            aria-label={isSelected ? `Deselect ${d.name}` : `Select ${d.name}`}
            onChange={() => toggleSelected(d.id)}
          />
        </label>
        <CardPreview design={d} scrolling={scrolling}>
          <button
            type="button"
            className={`design-card-fav ${isFav ? 'is-fav' : ''}`}
            aria-label={isFav ? `Remove ${d.name} from favorites` : `Add ${d.name} to favorites`}
            aria-pressed={isFav}
            onClick={(e) => { e.stopPropagation(); appStore.toggleFavorite(d.id); }}
          >
            <Icon name="star" size={15} filled={isFav} />
          </button>
          <div className="design-card-hover">
            <Button variant="primary" size="sm" icon="studio" onClick={(e) => { e.stopPropagation(); onOpenStudio(d.id); }}>Edit in Studio</Button>
            <Button size="sm" icon="play" onClick={(e) => { e.stopPropagation(); presentFromCard(d); }}>Present</Button>
            {multiDisplay ? (
              <Button size="sm" icon="monitor" onClick={(e) => { e.stopPropagation(); openDisplayDialog(d); }} title="Open on a chosen display with its own tone and window options">Display…</Button>
            ) : null}
          </div>
        </CardPreview>
        <div className="design-card-body">
          <div className="design-card-name"><span>{d.name}</span></div>
          <div className="design-card-meta">{isBuiltin ? d.family : d.origin === 'imported' ? 'Imported design' : 'Custom design'} · {d.elements.length} {d.elements.length === 1 ? 'element' : 'elements'}</div>
          <div className="design-card-foot">
            <div className="design-card-actions">
              {collection ? (
                <>
                  <IconButton label={`Move ${d.name} up in ${collection.name}`} icon="up" size="sm" disabled={inCollectionIndex <= 0} onClick={(e) => { e.stopPropagation(); moveDesignInCollection(collection, d, -1); }} />
                  <IconButton label={`Move ${d.name} down in ${collection.name}`} icon="down" size="sm" disabled={inCollectionIndex < 0 || inCollectionIndex >= collection.designIds.length - 1} onClick={(e) => { e.stopPropagation(); moveDesignInCollection(collection, d, 1); }} />
                  <IconButton label={`Remove ${d.name} from ${collection.name}`} icon="close" size="sm" onClick={(e) => { e.stopPropagation(); appStore.removeFromCollection(collection.id, d.id); }} />
                </>
              ) : null}
              <IconButton label={isBuiltin ? 'Duplicate preset' : 'Duplicate design'} icon="copy" size="sm" onClick={(e) => { e.stopPropagation(); const c = appStore.duplicateDesign(d.id); if (c) toast({ title: 'Duplicated', body: c.name, tone: 'success' }); }} />
              <IconButton label="Export JSON" icon="download" size="sm" onClick={(e) => { e.stopPropagation(); void exportOne(d); }} />
              {!isBuiltin ? <IconButton label="Rename" icon="edit" size="sm" onClick={(e) => { e.stopPropagation(); setRenameTarget(d); setRenameValue(d.name); }} /> : null}
              {!isBuiltin ? <IconButton label="Delete" icon="trash" size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setDeleteTarget(d); }} /> : null}
              <IconButton label="Add to collection" icon="front" size="sm" onClick={(e) => { e.stopPropagation(); setCollectionTarget(d); }} />
            </div>
            {multiDisplay ? (
              <label className="monitor-pick" onClick={(e) => e.stopPropagation()}>
                <Icon name="monitor" size={13} />
                <select
                  aria-label={`Display assignment for ${d.name}`}
                  value={assigned}
                  onChange={(e) => { e.stopPropagation(); assign(d.id, e.target.value); }}
                >
                  <option value="">No display</option>
                  {monitors.map((m) => (
                    <option key={m.id} value={monitorKey(m)}>{m.name}</option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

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
    <div className={`page ${scrolling ? 'is-scrolling' : ''}`} onScroll={onPageScroll}>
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
                <div className="design-grid">{designs.map((d) => renderDesignCard(d, c))}</div>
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
              <div className="design-grid">{otherDesigns.map((d) => renderDesignCard(d))}</div>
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
            <div className="design-grid">{visible.map((d) => renderDesignCard(d, activeCollection))}</div>
          )}
        </section>
      ) : (
        <div className="design-grid">
          {visible.map((d) => renderDesignCard(d))}
          {visible.length === 0 ? (
            <div className="empty-state">
              <Icon name="search" size={26} />
              <h4>{query.trim() || filter !== 'all' || collectionId ? 'No designs match' : 'No designs yet'}</h4>
              <p>{query.trim() || filter !== 'all' || collectionId ? 'Try a different search or filter. You can also create a blank design or import one.' : 'Create a blank design or import one to get started.'}</p>
              <Button variant="primary" icon="plus" onClick={() => { const d = appStore.createBlankDesign('Untitled Design'); if (d) onOpenStudio(d.id); }}>New design</Button>
            </div>
          ) : null}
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

      {/* Rename modal */}
      <Modal
        open={!!renameTarget}
        title="Rename design"
        onClose={() => setRenameTarget(null)}
        footer={
          <>
            <Button onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (renameTarget && appStore.renameDesign(renameTarget.id, renameValue)) {
                  setRenameTarget(null);
                }
              }}
            >
              Rename
            </Button>
          </>
        }
      >
        <TextInput value={renameValue} onChange={setRenameValue} maxLength={80} autoFocus ariaLabel="New design name" onKeyDown={(e) => {
          if (e.key === 'Enter' && renameTarget) {
            if (appStore.renameDesign(renameTarget.id, renameValue)) setRenameTarget(null);
          }
        }} />
      </Modal>

      {/* Delete modal */}
      <Modal
        open={!!deleteTarget}
        title="Delete design?"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <Button onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button
              variant="danger"
              icon="trash"
              onClick={() => {
                if (deleteTarget) {
                  appStore.deleteDesign(deleteTarget.id);
                  toast({ title: 'Design deleted', body: deleteTarget.name, tone: 'info' });
                }
                setDeleteTarget(null);
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          “{deleteTarget?.name}” will be removed from this device. This cannot be undone. Built-in presets are never deleted.
        </p>
      </Modal>

      {/* Bulk add / move to collection modal */}
      <Modal
        open={!!bulkAction}
        title={bulkAction === 'move' ? `Move ${selectedIds.length} selected to a collection` : `Add ${selectedIds.length} selected to a collection`}
        onClose={() => setBulkAction(null)}
      >
        <p style={{ marginTop: 0 }}>
          {selectedIds.length === 1 ? '1 design is selected.' : `${selectedIds.length} designs are selected.`}{' '}
          {bulkAction === 'move' ? 'Moving removes them from every other collection.' : 'Adding keeps them in their other collections too.'}
        </p>
        {app.collections.length === 0 ? (
          <p>No collections yet. Create one below to group the selected designs.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {app.collections.map((c) => {
              const allIn = selectedIds.every((id) => c.designIds.includes(id));
              return (
                <div key={c.id} className="setting-row collection-pick-row" style={{ padding: '0.45rem 0' }}>
                  <div className="setting-row-text">
                    <div className="setting-row-label">{c.name}</div>
                    <div className="setting-row-desc">{c.designIds.length} {c.designIds.length === 1 ? 'design' : 'designs'}{allIn ? ' · includes all selected' : ''}</div>
                  </div>
                  <div className="setting-row-ctl collection-pick-actions">
                    <Button size="sm" variant={allIn && bulkAction !== 'move' ? 'accentSoft' : 'default'} icon={bulkAction === 'move' ? 'front' : allIn ? 'check' : 'plus'} onClick={() => applyBulkToCollection(c.id, bulkAction === 'move' ? 'move' : 'add')}>
                      {bulkAction === 'move' ? `Move here` : allIn ? 'Included' : 'Add here'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem' }}>
          <TextInput value={bulkNewCollection} onChange={setBulkNewCollection} placeholder="New collection name" maxLength={60} ariaLabel="New collection name for selected designs" />
          <Button icon="plus" onClick={bulkCreateCollection}>Create and {bulkAction === 'move' ? 'move' : 'add'}</Button>
        </div>
      </Modal>

      {/* Collections modal */}
      <Modal open={!!collectionTarget} title={`Collections · ${collectionTarget?.name ?? ''}`} onClose={() => setCollectionTarget(null)}>
        {app.collections.length === 0 ? (
          <p style={{ marginTop: 0 }}>No collections yet. Create one to group designs for a room, a mood or a monitor.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {app.collections.map((c) => {
              const inCol = !!collectionTarget && c.designIds.includes(collectionTarget.id);
              const inOther = !!collectionTarget && app.collections.some((x) => x.id !== c.id && x.designIds.includes(collectionTarget.id));
              return (
                <div key={c.id} className="setting-row collection-pick-row" style={{ padding: '0.45rem 0' }}>
                  <div className="setting-row-text">
                    <div className="setting-row-label">{c.name}</div>
                    <div className="setting-row-desc">{c.designIds.length} {c.designIds.length === 1 ? 'design' : 'designs'}{inCol ? ' · includes this design' : ''}</div>
                  </div>
                  <div className="setting-row-ctl collection-pick-actions">
                    {inOther && !inCol ? (
                      <Button size="sm" icon="front" title={`Move to ${c.name} from the other collections`} onClick={() => {
                        if (!collectionTarget) return;
                        for (const other of app.collections) if (other.id !== c.id) appStore.removeFromCollection(other.id, collectionTarget.id);
                        appStore.addToCollection(c.id, collectionTarget.id);
                        toast({ title: 'Moved to collection', body: `${collectionTarget.name} · ${c.name}`, tone: 'success' });
                      }}>Move here</Button>
                    ) : null}
                    <Button size="sm" variant={inCol ? 'accentSoft' : 'default'} icon={inCol ? 'check' : 'plus'} onClick={() => collectionTarget && appStore.toggleInCollection(c.id, collectionTarget.id)}>
                      {inCol ? 'Included' : 'Add'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.9rem' }}>
          <TextInput value={newCollectionName} onChange={setNewCollectionName} placeholder="New collection name" maxLength={60} ariaLabel="New collection name" />
          <Button
            icon="plus"
            onClick={() => {
              const name = newCollectionName.trim();
              if (!name || !collectionTarget) return;
              const existing = app.collections.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
              const existed = !!existing;
              const c = existing ?? appStore.createCollection(name);
              const already = c.designIds.includes(collectionTarget.id);
              appStore.addToCollection(c.id, collectionTarget.id);
              setNewCollectionName('');
              toast({
                title: !existed ? 'Collection created' : already ? 'Already in collection' : 'Added to collection',
                body: c.name,
                tone: 'success',
              });
            }}
          >
            Create
          </Button>
        </div>
      </Modal>

      {/* Open on display modal */}
      <Modal
        open={!!displayTarget}
        title={`Open “${displayTarget?.name ?? ''}” on a display`}
        onClose={() => setDisplayTarget(null)}
        footer={
          <>
            <Button onClick={() => setDisplayTarget(null)}>Cancel</Button>
            <Button variant="primary" icon="play" onClick={openOnDisplay}>Open</Button>
          </>
        }
      >
        <div className="open-display-form">
          <div className="od-field">
            <span className="od-label">Display</span>
            <Select
              ariaLabel="Target display"
              value={displayKey}
              onChange={setDisplayKey}
              options={[
                { value: '', label: 'Auto (assigned display or primary)' },
                ...monitors.map((m) => ({ value: monitorKey(m), label: `${m.name} · ${m.width}×${m.height}` })),
              ]}
            />
          </div>
          <div className="od-field">
            <span className="od-label">Clock tone</span>
            <Segmented
              full
              ariaLabel="Clock tone for this window"
              value={displayTone}
              onChange={(v) => setDisplayTone(v as 'auto' | 'dark' | 'light')}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
            />
          </div>
          <div className="setting-row" style={{ padding: '0.3rem 0' }}>
            <div className="setting-row-text">
              <div className="setting-row-label">Always on top</div>
              <div className="setting-row-desc">Keep this clock window above other windows.</div>
            </div>
            <Toggle checked={displayTop} onChange={setDisplayTop} label="Always on top" />
          </div>
          <div className="setting-row" style={{ padding: '0.3rem 0' }}>
            <div className="setting-row-text">
              <div className="setting-row-label">Save as clock window</div>
              <div className="setting-row-desc">Reopen this design on this display at launch and from Settings.</div>
            </div>
            <Toggle checked={displaySave} onChange={setDisplaySave} label="Save as clock window" />
          </div>
          <p className="od-note">
            {isDesktop()
              ? 'Opens a new independent borderless clock window on the chosen display. You can open several at once.'
              : 'In the browser the clock opens in this window. Virtual displays show a preview label. Real windows open in the Windows app.'}
          </p>
        </div>
      </Modal>

      {/* Export set modal */}
      <Modal
        open={exportOpen}
        title="Export designs"
        onClose={() => setExportOpen(false)}
        footer={
          <>
            <Button onClick={() => setExportOpen(false)}>Cancel</Button>
            <Button variant="primary" icon="download" disabled={exportBusy || exportSelected.length === 0} onClick={() => void exportSet()}>
              {exportBusy ? 'Preparing…' : `Export ${exportSelected.length} ${exportSelected.length === 1 ? 'design' : 'designs'}`}
            </Button>
          </>
        }
      >
        <p style={{ marginTop: 0 }}>
          One portable JSON file with the chosen designs and the video files they use. Import it from the Library on another machine. Built-in presets travel as copies.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
          <Button size="sm" variant="ghost" onClick={() => setExportSelected(app.designs.map((d) => d.id))}>Select all</Button>
          <Button size="sm" variant="ghost" onClick={() => setExportSelected(app.designs.filter((d) => d.origin !== 'builtin').map((d) => d.id))}>Only my designs</Button>
          <Button size="sm" variant="ghost" onClick={() => setExportSelected([])}>Clear</Button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', maxHeight: '18rem', overflowY: 'auto' }}>
          {app.designs.map((d) => {
            const on = exportSelected.includes(d.id);
            return (
              <div key={d.id} className="setting-row" style={{ padding: '0.35rem 0' }}>
                <div className="setting-row-text">
                  <div className="setting-row-label">{d.name}</div>
                  <div className="setting-row-desc">{d.origin === 'builtin' ? 'Built-in preset' : d.origin === 'imported' ? 'Imported design' : 'Custom design'} · {d.elements.length} {d.elements.length === 1 ? 'element' : 'elements'}</div>
                </div>
                <Toggle checked={on} onChange={(v) => setExportSelected((cur) => (v ? [...cur, d.id] : cur.filter((id) => id !== d.id)))} label={`Include ${d.name}`} />
              </div>
            );
          })}
        </div>
        <p className="od-note" style={{ marginBottom: 0 }}>
          Your library holds {app.designs.filter((d) => d.origin !== 'builtin').length} of 200 custom designs. Imports that would pass 200 are refused with a clear message; nothing is dropped silently.
        </p>
      </Modal>

      {/* Import preview modal */}
      <ImportPreviewModal
        plan={importPlan}
        choices={importChoices}
        onChoice={(index, choice) => setImportChoices((cur) => ({ ...cur, [index]: choice }))}
        onCancel={() => { if (!importBusy) { setImportPlan(null); setPendingImportText(null); setImportChoices({}); } }}
        onConfirm={() => void confirmImport()}
        busy={importBusy}
      />

      {/* Rename collection modal */}
      <Modal
        open={!!renameCollectionTarget}
        title="Rename collection"
        onClose={() => setRenameCollectionTarget(null)}
        footer={
          <>
            <Button onClick={() => setRenameCollectionTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (renameCollectionTarget && appStore.renameCollection(renameCollectionTarget.id, renameCollectionValue)) setRenameCollectionTarget(null);
                else toast({ title: 'That name is already used', body: 'Choose a different collection name.', tone: 'warn' });
              }}
            >
              Rename
            </Button>
          </>
        }
      >
        <TextInput value={renameCollectionValue} onChange={setRenameCollectionValue} maxLength={60} autoFocus ariaLabel="Collection name" />
      </Modal>

      {/* New collection modal */}
      <Modal
        open={newCollectionOpen}
        title="New collection"
        onClose={() => setNewCollectionOpen(false)}
        footer={
          <>
            <Button onClick={() => setNewCollectionOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const name = newCollectionName.trim();
                if (!name) return;
                if (app.collections.some((c) => c.name.trim().toLowerCase() === name.toLowerCase())) {
                  toast({ title: 'That name is already used', body: 'Choose a different collection name.', tone: 'warn' });
                  return;
                }
                const c = appStore.createCollection(name);
                setNewCollectionOpen(false);
                setCollectionId(c.id);
              }}
            >
              Create collection
            </Button>
          </>
        }
      >
        <TextInput value={newCollectionName} onChange={setNewCollectionName} placeholder="e.g. Living room, Focus, Night" maxLength={60} autoFocus ariaLabel="Collection name" />
      </Modal>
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
