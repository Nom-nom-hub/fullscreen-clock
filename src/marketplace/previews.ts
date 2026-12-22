import type { MarketplaceCatalogItem, MarketplacePackage, MarketplaceSource } from '../schema/types';
import { fetchPackage } from '../services/marketplace';

/**
 * Lazily downloads marketplace packages so a card can show what the clock or plugin
 * actually looks like before installing. Results are kept for the whole session.
 */
export type PreviewEntry =
  | { status: 'loading' }
  | { status: 'ready'; pkg: MarketplacePackage }
  | { status: 'error'; message: string };

const cache = new Map<string, PreviewEntry>();
const listeners = new Set<() => void>();
let active = 0;
const queue: Array<() => void> = [];

function keyOf(sourceId: string, itemId: string): string {
  return `${sourceId}:${itemId}`;
}

function emit() {
  listeners.forEach((l) => l());
}

function pump() {
  while (active < 4 && queue.length > 0) {
    const job = queue.shift()!;
    active += 1;
    job();
  }
}

export function subscribePreviews(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getPreview(sourceId: string, itemId: string): PreviewEntry | undefined {
  return cache.get(keyOf(sourceId, itemId));
}

/** Drop cached previews (used when a catalog is re-synced so new packages show up). */
export function clearPreviews() {
  cache.clear();
  emit();
}

export function requestPreview(sourceId: string, source: MarketplaceSource, item: MarketplaceCatalogItem): void {
  const key = keyOf(sourceId, item.id);
  if (cache.has(key)) return;
  cache.set(key, { status: 'loading' });
  emit();
  queue.push(() => {
    fetchPackage(source.url, item)
      .then((pkg) => cache.set(key, { status: 'ready', pkg }))
      .catch((e) => cache.set(key, { status: 'error', message: e instanceof Error ? e.message : 'Preview unavailable' }))
      .finally(() => {
        active -= 1;
        emit();
        pump();
      });
  });
  pump();
}
