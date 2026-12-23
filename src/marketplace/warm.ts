import type { MarketplaceCatalogItem, MarketplaceSource } from '../schema/types';
import { appStore } from '../store/appStore';
import { requestPreview } from './previews';

/** How many first-screen design cards the Marketplace normally requests at once. */
export const PREVIEW_WARM_COUNT = 8;

/**
 * Ask the preview cache for the first visible marketplace designs.
 * requestPreview keeps existing entries, so repeated calls never rebuild the cache.
 */
export function warmPreviewCache(
  sourceId: string,
  source: MarketplaceSource,
  items: MarketplaceCatalogItem[],
  max = PREVIEW_WARM_COUNT
): number {
  const chosen = items.filter((item) => item.kind === 'design').slice(0, max);
  for (const item of chosen) requestPreview(sourceId, source, item);
  return chosen.length;
}

/** Warm the official Marketplace previews in the background. Existing cached previews stay untouched. */
export async function warmMarketplacePreviews(): Promise<void> {
  let marketplace = appStore.state.marketplace;
  let source: MarketplaceSource | undefined = marketplace.sources.find((s) => s.official) ?? marketplace.sources[0];
  if (!source) return;
  const sourceId = source.id;
  if (!marketplace.catalogs[sourceId]) {
    try {
      await appStore.syncMarketplace(false);
    } catch {
      return;
    }
    marketplace = appStore.state.marketplace;
    const refreshed = marketplace.sources.find((s) => s.id === sourceId);
    if (!refreshed) return;
    source = refreshed;
  }
  if (!source) return;
  const catalog = marketplace.catalogs[sourceId]?.catalog;
  if (!catalog) return;
  warmPreviewCache(source.id, source, catalog.items);
}
