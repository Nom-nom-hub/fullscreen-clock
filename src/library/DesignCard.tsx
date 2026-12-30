import { memo, useEffect, useRef, useState, type DragEvent as ReactDragEvent, type ReactNode } from 'react';
import { StageSurface } from '../clock/Stage';
import { Button, Icon, IconButton } from '../components/ui';
import type { Collection, Design, Settings } from '../schema/types';
import type { MonitorInfo } from '../services/desktop';
import { monitorKey } from '../services/monitors';
import { appStore, useApp } from '../store/appStore';
import { toast } from '../services/notify';
import { designOwnHourCycles, hourCycleLabel } from '../clock/hourCycle';
import type { LibDrag } from './collectionHelpers';

/** Pauses a card's clock preview while it is offscreen or while the grid is being scrolled. */
function CardPreview({ design, scrolling, children }: { design: Design; scrolling: boolean; children: ReactNode }) {
  const app = useApp();
  const ownBadge = designOwnHourCycles(design).formats.map(hourCycleLabel).join('/');
  const holderRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  // Offscreen cards keep a cheap placeholder until they come near the viewport.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const el = holderRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      setMounted(true);
      return;
    }
    const io = new IntersectionObserver(
      (rows) => {
        const hit = rows.some((r) => r.isIntersecting);
        setVisible(hit);
        // Mount near the viewport, and release the preview again once the card is far away.
        setMounted(hit);
      },
      { rootMargin: '160px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={holderRef} className="design-card-preview">
      {mounted ? <PreviewStage design={design} settings={app.settings} playing={visible && !scrolling} /> : null}
      <span className="design-card-badge">
        {design.origin === 'builtin' ? 'Preset' : design.origin === 'imported' ? 'Imported' : 'My design'}
        {ownBadge ? ` · Own ${ownBadge} format` : ''}
      </span>
      {children}
    </div>
  );
}

/** The clock canvas is the expensive part of a card; skip its render unless its inputs change. */
const PreviewStage = memo(function PreviewStage({ design, settings, playing }: { design: Design; settings: Settings; playing: boolean }) {
  return <StageSurface design={design} settings={settings} playing={playing} />;
});

export interface DesignCardProps {
  design: Design;
  collection?: Collection;
  scrolling: boolean;
  isFav: boolean;
  assigned: string;
  isSelected: boolean;
  canDrag: boolean;
  dragging: boolean;
  cardDrop: boolean;
  multiDisplay: boolean;
  monitors: MonitorInfo[];
  collectionIndex: number;
  onOpenStudio: (id: string) => void;
  onPresent: (design: Design) => void;
  onOpenDisplay: (design: Design) => void;
  onExportOne: (design: Design) => void;
  onShareDesign: (design: Design) => void;
  onPrepareMarketplace: (design: Design) => void;
  onRename: (design: Design) => void;
  onDelete: (design: Design) => void;
  onAddToCollection: (design: Design) => void;
  onToggleSelected: (id: string) => void;
  onMoveInCollection: (collection: Collection, design: Design, delta: -1 | 1) => void;
  onAssign: (designId: string, key: string) => void;
  onDragStart: (e: ReactDragEvent, drag: LibDrag) => void;
  onDragEnd: () => void;
  onDragOverCard: (e: ReactDragEvent, design: Design, collection?: Collection) => void;
  onDropCard: (e: ReactDragEvent, design: Design, collection?: Collection) => void;
}

/** One design card, shared by the flat grid, collection sections and the other-designs section. */
export function DesignCard({
  design: d,
  collection,
  scrolling,
  isFav,
  assigned,
  isSelected,
  canDrag,
  dragging,
  cardDrop,
  multiDisplay,
  monitors,
  collectionIndex,
  onOpenStudio,
  onPresent,
  onOpenDisplay,
  onExportOne,
  onShareDesign,
  onPrepareMarketplace,
  onRename,
  onDelete,
  onAddToCollection,
  onToggleSelected,
  onMoveInCollection,
  onAssign,
  onDragStart,
  onDragEnd,
  onDragOverCard,
  onDropCard,
}: DesignCardProps) {
  const isBuiltin = d.origin === 'builtin';
  return (
    <div
      className={`design-card ${isSelected ? 'is-selected' : ''} ${dragging ? 'is-dragging' : ''} ${cardDrop ? 'is-drop-target' : ''}`}
      role="group"
      data-design-id={d.id}
      aria-label={`${d.name} design`}
      draggable={canDrag}
      onDragStart={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('button,input,select,label,textarea,a')) {
          e.preventDefault();
          return;
        }
        onDragStart(e, { kind: 'design', id: d.id, collectionId: collection?.id ?? null });
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => onDragOverCard(e, d, collection)}
      onDrop={(e) => onDropCard(e, d, collection)}
      onClick={() => onOpenStudio(d.id)}
    >
      <label className="design-card-select" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={isSelected}
          aria-label={isSelected ? `Deselect ${d.name}` : `Select ${d.name}`}
          onChange={() => onToggleSelected(d.id)}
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
          <Button size="sm" icon="play" onClick={(e) => { e.stopPropagation(); onPresent(d); }}>Present</Button>
          {multiDisplay ? (
            <Button size="sm" icon="monitor" onClick={(e) => { e.stopPropagation(); onOpenDisplay(d); }} title="Open on a chosen display with its own tone and window options">Display…</Button>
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
                <IconButton label={`Move ${d.name} up in ${collection.name}`} icon="up" size="sm" disabled={collectionIndex <= 0} onClick={(e) => { e.stopPropagation(); onMoveInCollection(collection, d, -1); }} />
                <IconButton label={`Move ${d.name} down in ${collection.name}`} icon="down" size="sm" disabled={collectionIndex < 0 || collectionIndex >= collection.designIds.length - 1} onClick={(e) => { e.stopPropagation(); onMoveInCollection(collection, d, 1); }} />
                <IconButton label={`Remove ${d.name} from ${collection.name}`} icon="close" size="sm" onClick={(e) => { e.stopPropagation(); appStore.removeFromCollection(collection.id, d.id); }} />
              </>
            ) : null}
            <IconButton label={isBuiltin ? 'Duplicate preset' : 'Duplicate design'} icon="copy" size="sm" onClick={(e) => { e.stopPropagation(); const c = appStore.duplicateDesign(d.id); if (c) toast({ title: 'Duplicated', body: c.name, tone: 'success' }); }} />
            <IconButton label="Export JSON" icon="download" size="sm" onClick={(e) => { e.stopPropagation(); void onExportOne(d); }} />
            <IconButton label="Share as .fsc" icon="share" size="sm" onClick={(e) => { e.stopPropagation(); onShareDesign(d); }} />
            <IconButton label="Prepare for marketplace" icon="package" size="sm" onClick={(e) => { e.stopPropagation(); onPrepareMarketplace(d); }} />
            {!isBuiltin ? <IconButton label="Rename" icon="edit" size="sm" onClick={(e) => { e.stopPropagation(); onRename(d); }} /> : null}
            {!isBuiltin ? <IconButton label="Delete" icon="trash" size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); onDelete(d); }} /> : null}
            <IconButton label="Add to collection" icon="front" size="sm" onClick={(e) => { e.stopPropagation(); onAddToCollection(d); }} />
          </div>
          {multiDisplay ? (
            <label className="monitor-pick" onClick={(e) => e.stopPropagation()}>
              <Icon name="monitor" size={13} />
              <select
                aria-label={`Display assignment for ${d.name}`}
                value={assigned}
                onChange={(e) => { e.stopPropagation(); onAssign(d.id, e.target.value); }}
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
}
