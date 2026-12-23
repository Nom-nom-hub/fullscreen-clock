import type { Collection, Design } from '../schema/types';
import type { ToastEvent } from '../services/notify';
import { appStore } from '../store/appStore';

export type LibDrag = { kind: 'collection'; id: string } | { kind: 'design'; id: string; collectionId: string | null };

export interface LibraryFeedback {
  liveMessage?: string;
  toast?: ToastEvent;
  changed?: number;
}

/** Read a drag payload from a stored drag item or from the drag event's text data. */
export function parseLibDrag(raw: string): LibDrag | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LibDrag;
    return parsed && (parsed.kind === 'collection' || parsed.kind === 'design') ? parsed : null;
  } catch {
    return null;
  }
}

/** Move a collection up or down with the keyboard buttons and return the live message. */
export function moveCollectionByDelta(collections: Collection[], collection: Collection, delta: -1 | 1): string | null {
  const from = collections.findIndex((c) => c.id === collection.id);
  if (!appStore.reorderCollection(collection.id, delta)) return null;
  return `Moved collection ${collection.name} to position ${Math.max(1, from + delta + 1)} of ${collections.length}.`;
}

/** Move a design up or down inside its collection with the keyboard buttons and return the live message. */
export function moveDesignInCollectionByDelta(collection: Collection, design: Design, delta: -1 | 1): string | null {
  const from = collection.designIds.indexOf(design.id);
  if (!appStore.reorderCollectionDesign(collection.id, design.id, delta)) return null;
  return `Moved ${design.name} to position ${Math.max(1, from + delta + 1)} of ${collection.designIds.length} in ${collection.name}.`;
}

/** Apply a drag that lands on a collection section or on one of its cards. */
export function dropOnCollectionTarget(
  item: LibDrag,
  collections: Collection[],
  designs: Design[],
  targetCollectionId: string,
): LibraryFeedback | null {
  const target = collections.find((c) => c.id === targetCollectionId);
  if (!target) return null;
  if (item.kind === 'collection') {
    const targetIndex = collections.findIndex((c) => c.id === targetCollectionId);
    if (item.id !== targetCollectionId && appStore.moveCollectionTo(item.id, targetIndex)) {
      const moved = collections.find((c) => c.id === item.id);
      const msg = `Moved collection ${moved?.name ?? item.id} to position ${targetIndex + 1} of ${collections.length}.`;
      return { liveMessage: msg, toast: { title: 'Collection moved', body: msg, tone: 'success' } };
    }
    return null;
  }
  const design = designs.find((d) => d.id === item.id);
  if (!design) return null;
  if (item.collectionId === targetCollectionId) return null;
  if (item.collectionId) {
    // Dragging into another collection moves the design out of every other collection.
    const moved = appStore.applyDesignsToCollection(targetCollectionId, [item.id], 'move');
    if (moved > 0) {
      const msg = `Moved ${design.name} to the end of ${target.name}.`;
      return { liveMessage: msg, toast: { title: 'Moved to collection', body: `${design.name} · ${target.name}`, tone: 'success' } };
    }
    return null;
  }
  if (appStore.addToCollection(targetCollectionId, item.id)) {
    const msg = `Added ${design.name} to the end of ${target.name}.`;
    return { liveMessage: msg, toast: { title: 'Added to collection', body: `${design.name} · ${target.name}`, tone: 'success' } };
  }
  return null;
}

/** Apply a drag that lands on another design card inside a collection. */
export function dropDesignOnCardTarget(
  item: LibDrag,
  collections: Collection[],
  designs: Design[],
  targetCollectionId: string,
  targetDesignId: string,
): LibraryFeedback | null {
  if (item.kind !== 'design' || item.id === targetDesignId) return null;
  const collection = collections.find((c) => c.id === targetCollectionId);
  const design = designs.find((d) => d.id === item.id);
  if (!collection || !design) return null;
  if (item.collectionId === targetCollectionId) {
    const fromIndex = collection.designIds.indexOf(item.id);
    const targetIndex = collection.designIds.indexOf(targetDesignId);
    if (targetIndex < 0 || fromIndex < 0) return null;
    // Dropping onto a card places the dragged design before that card, also when dragged downward.
    const insertIndex = fromIndex < targetIndex ? targetIndex - 1 : targetIndex;
    if (appStore.moveCollectionDesignTo(targetCollectionId, item.id, insertIndex)) {
      return { liveMessage: `Moved ${design.name} to position ${insertIndex + 1} of ${collection.designIds.length} in ${collection.name}.` };
    }
    return null;
  }
  if (item.collectionId) {
    if (appStore.applyDesignsToCollection(targetCollectionId, [item.id], 'move') > 0) {
      const msg = `Moved ${design.name} into ${collection.name}.`;
      return { liveMessage: msg, toast: { title: 'Moved to collection', body: `${design.name} · ${collection.name}`, tone: 'success' } };
    }
    return null;
  }
  if (appStore.addToCollection(targetCollectionId, item.id)) {
    const msg = `Added ${design.name} to ${collection.name}.`;
    return { liveMessage: msg, toast: { title: 'Added to collection', body: `${design.name} · ${collection.name}`, tone: 'success' } };
  }
  return null;
}

/** Add or move the selected designs into one collection and return the live message and toast. */
export function applyBulkToCollectionTarget(
  targetId: string,
  mode: 'add' | 'move',
  selectedIds: string[],
): LibraryFeedback | null {
  // Read the store directly: a collection created in this same handler is not in this render's `app.collections` yet.
  const target = appStore.state.collections.find((c) => c.id === targetId);
  if (!target || selectedIds.length === 0) return null;
  const changed = appStore.applyDesignsToCollection(targetId, selectedIds, mode);
  const verb = mode === 'add' ? 'Added' : 'Moved';
  const msg = changed > 0
    ? `${verb} ${selectedIds.length} ${selectedIds.length === 1 ? 'design' : 'designs'} ${mode === 'add' ? 'to' : 'into'} ${target.name}.`
    : `No ${mode === 'add' ? 'new designs to add to' : 'designs to move into'} ${target.name}.`;
  return {
    liveMessage: msg,
    changed,
    toast: {
      title: mode === 'add' ? 'Added to collection' : 'Moved to collection',
      body: `${changed > 0 ? `${selectedIds.length} selected` : 'No change'} · ${target.name}`,
      tone: changed > 0 ? 'success' : 'info',
    },
  };
}

/** Create a new collection for the bulk selection and apply the add or move action. */
export function createBulkCollectionTarget(
  name: string,
  action: 'add' | 'move' | null,
  selectedIds: string[],
  collections: Collection[],
): { feedback: LibraryFeedback | null; created: boolean } {
  const clean = name.trim();
  if (!clean || selectedIds.length === 0) return { feedback: null, created: false };
  const existing = collections.find((c) => c.name.trim().toLowerCase() === clean.toLowerCase());
  if (existing) {
    return {
      created: false,
      feedback: { toast: { title: 'That name is already used', body: 'Pick the existing collection from the list.', tone: 'warn' } },
    };
  }
  const c = appStore.createCollection(clean);
  return { created: true, feedback: applyBulkToCollectionTarget(c.id, action === 'move' ? 'move' : 'add', selectedIds) };
}
