import type { Collection } from '../schema/types';
import { sanitizeCollection } from '../schema/validate';

/** Clean collections loaded from disk: valid ids/names, no duplicate collections or members, only existing designs. */
export function sanitizeCollections(raw: unknown, validDesignIds: Set<string>): Collection[] {
  const out: Collection[] = [];
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const item of Array.isArray(raw) ? raw : []) {
    const c = sanitizeCollection(item);
    if (!c || ids.has(c.id)) continue;
    const baseName = c.name.trim().slice(0, 60) || 'Collection';
    let cleanName = baseName;
    let suffix = 2;
    while (names.has(cleanName.toLowerCase())) cleanName = `${baseName.slice(0, 55)} ${suffix++}`;
    names.add(cleanName.toLowerCase());
    ids.add(c.id);
    out.push({
      ...c,
      name: cleanName,
      designIds: [...new Set(c.designIds)].filter((id) => validDesignIds.has(id)),
    });
  }
  return out;
}

/** Names of designs and the final member list for a whole-library collection change. */
export function collectionAfterBulk(
  collections: Collection[],
  targetId: string,
  designIds: string[],
  mode: 'add' | 'move',
): { collections: Collection[]; changed: number } {
  const selected = [...new Set(designIds)];
  let changed = 0;
  const next = collections.map((c) => {
    if (c.id === targetId) {
      const add = selected.filter((id) => !c.designIds.includes(id));
      changed = Math.max(changed, add.length);
      return add.length ? { ...c, designIds: [...c.designIds, ...add] } : c;
    }
    if (mode !== 'move') return c;
    const keep = c.designIds.filter((id) => !selected.includes(id));
    if (keep.length === c.designIds.length) return c;
    changed = Math.max(changed, c.designIds.length - keep.length);
    return { ...c, designIds: keep };
  });
  return { collections: next, changed };
}

function mapCollection(collections: Collection[], id: string, update: (c: Collection) => Collection): Collection[] {
  return collections.map((c) => (c.id === id ? update(c) : c));
}

/** Append a design to a collection unless it is already a member. */
export function addCollectionDesign(collections: Collection[], collectionId: string, designId: string): Collection[] | null {
  const c = collections.find((x) => x.id === collectionId);
  if (!c || c.designIds.includes(designId)) return null;
  return mapCollection(collections, collectionId, (x) => ({ ...x, designIds: [...x.designIds, designId] }));
}

/** Remove a design from one collection. */
export function removeCollectionDesign(collections: Collection[], collectionId: string, designId: string): Collection[] | null {
  const c = collections.find((x) => x.id === collectionId);
  if (!c || !c.designIds.includes(designId)) return null;
  return mapCollection(collections, collectionId, (x) => ({ ...x, designIds: x.designIds.filter((d) => d !== designId) }));
}

/** Toggle a design in one collection. */
export function toggleCollectionDesign(collections: Collection[], collectionId: string, designId: string): Collection[] {
  return mapCollection(collections, collectionId, (c) => ({
    ...c,
    designIds: c.designIds.includes(designId) ? c.designIds.filter((x) => x !== designId) : [...c.designIds, designId],
  }));
}

/** Move a design out of one collection and to the end of another. */
export function moveDesignBetweenCollectionLists(
  collections: Collection[],
  fromCollectionId: string,
  toCollectionId: string,
  designId: string,
): Collection[] | null {
  if (fromCollectionId === toCollectionId) return null;
  const from = collections.find((c) => c.id === fromCollectionId);
  const to = collections.find((c) => c.id === toCollectionId);
  if (!from || !to || !from.designIds.includes(designId)) return null;
  return collections.map((c) => {
    if (c.id === fromCollectionId) return { ...c, designIds: c.designIds.filter((d) => d !== designId) };
    if (c.id === toCollectionId) return { ...c, designIds: c.designIds.includes(designId) ? c.designIds : [...c.designIds, designId] };
    return c;
  });
}

/** Move a collection up or down in the chosen Library section order. */
export function moveCollectionByStep(collections: Collection[], id: string, delta: -1 | 1): Collection[] | null {
  const list = [...collections];
  const i = list.findIndex((c) => c.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return null;
  [list[i], list[j]] = [list[j], list[i]];
  return list;
}

/** Move a collection to an absolute index. */
export function moveCollectionToIndex(collections: Collection[], id: string, toIndex: number): Collection[] | null {
  const list = [...collections];
  const from = list.findIndex((c) => c.id === id);
  const to = Math.max(0, Math.min(list.length - 1, Math.trunc(toIndex)));
  if (from < 0 || to === from) return null;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return list;
}

/** Move a design to an absolute index inside its collection. */
export function moveCollectionDesignToIndex(
  collections: Collection[],
  collectionId: string,
  designId: string,
  toIndex: number,
): Collection[] | null {
  const c = collections.find((x) => x.id === collectionId);
  if (!c) return null;
  const ids = [...c.designIds];
  const from = ids.indexOf(designId);
  const to = Math.max(0, Math.min(ids.length - 1, Math.trunc(toIndex)));
  if (from < 0 || to === from) return null;
  const [item] = ids.splice(from, 1);
  ids.splice(to, 0, item);
  return mapCollection(collections, collectionId, (x) => ({ ...x, designIds: ids }));
}

/** Move a design up or down inside its collection's chosen order. */
export function reorderCollectionDesignByStep(
  collections: Collection[],
  collectionId: string,
  designId: string,
  delta: -1 | 1,
): Collection[] | null {
  const c = collections.find((x) => x.id === collectionId);
  if (!c) return null;
  const ids = [...c.designIds];
  const i = ids.indexOf(designId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return mapCollection(collections, collectionId, (x) => ({ ...x, designIds: ids }));
}
