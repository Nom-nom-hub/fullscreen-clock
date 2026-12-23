import type { Collection, Design } from '../schema/types';

/** Family labels in first-seen order; custom and imported designs share "My Designs". */
export function libraryFamilies(designs: Design[]): string[] {
  const seen: string[] = [];
  for (const d of designs) {
    const f = d.origin === 'user' || d.origin === 'imported' ? 'My Designs' : d.family;
    if (!seen.includes(f)) seen.push(f);
  }
  return seen;
}

/** Designs that pass the active family, favourites and search filters. */
export function visibleLibraryDesigns(
  designs: Design[],
  favorites: string[],
  query: string,
  filter: string,
  activeCollection: Collection | null
): Design[] {
  const q = query.trim().toLowerCase();
  const matches = (d: Design) => {
    if (filter === 'favorites' && !favorites.includes(d.id)) return false;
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
      .map((id) => designs.find((d) => d.id === id))
      .filter((d): d is Design => !!d && matches(d));
  }
  return designs.filter(matches);
}

export function shouldShowCollectionSections(collectionId: string | null, filter: string, query: string, collections: Collection[]): boolean {
  return !collectionId && filter === 'all' && !query.trim() && collections.length > 0;
}

/** Collection sections in their saved order, with missing design ids dropped. */
export function libraryCollectionSections(collections: Collection[], designs: Design[]): { collection: Collection; designs: Design[] }[] {
  const byId = new Map(designs.map((d) => [d.id, d]));
  return collections.map((c) => ({
    collection: c,
    designs: c.designIds.map((id) => byId.get(id)).filter((d): d is Design => !!d),
  }));
}

/** Designs that are not in any collection, for the "Other designs" section. */
export function otherLibraryDesigns(designs: Design[], collections: Collection[]): Design[] {
  const grouped = new Set(collections.flatMap((c) => c.designIds));
  return designs.filter((d) => !grouped.has(d.id));
}
