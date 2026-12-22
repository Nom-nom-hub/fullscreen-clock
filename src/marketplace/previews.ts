import type { Design, MarketplaceCatalogItem, MarketplacePackage, MarketplaceSource } from '../schema/types';
import { fetchPackage } from '../services/marketplace';
import { validateDesign } from '../schema/validate';

/**
 * Lazily downloads marketplace packages so a card can show what the clock or plugin
 * actually looks like before installing. Results are kept for the whole session.
 */
export type PreviewEntry =
  | { status: 'loading' }
  | { status: 'ready'; pkg: MarketplacePackage }
  | { status: 'error'; message: string };

/** Retry a failed preview after this delay so a short network drop does not last all session. */
export const PREVIEW_RETRY_MS = 5000;

const cache = new Map<string, PreviewEntry>();
const listeners = new Set<() => void>();
const retries = new Map<string, ReturnType<typeof setTimeout>>();
let generation = 0;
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

function clearRetry(key: string) {
  const timer = retries.get(key);
  if (timer !== undefined) {
    clearTimeout(timer);
    retries.delete(key);
  }
}

/** Validate one package design and remove remote media so a preview never contacts outside hosts. */
export function sanitizePreviewDesign(raw: unknown): Design | null {
  try {
    const res = validateDesign(raw);
    if (!res.ok || !res.design) return null;
    const d = res.design;
    const bg = d.canvas.background;
    if (bg.type === 'image' && bg.image.src) {
      d.canvas.background = { ...bg, image: { ...bg.image, src: '' } };
    } else if (bg.type === 'video' && bg.video.src) {
      d.canvas.background = { ...bg, video: { ...bg.video, src: '' } };
    }
    return d;
  } catch {
    return null;
  }
}

/** Clean a downloaded package for preview rendering. Invalid designs are skipped or rejected. */
export function sanitizePreviewPackage(pkg: MarketplacePackage): MarketplacePackage | null {
  if (!pkg || typeof pkg !== 'object') return null;
  if (pkg.kind === 'design') {
    const design = sanitizePreviewDesign(pkg.design);
    return design ? { ...pkg, design } : null;
  }
  if (pkg.kind === 'plugin') {
    const designs = (pkg.designs ?? []).map(sanitizePreviewDesign).filter((d): d is Design => d !== null);
    return { ...pkg, designs };
  }
  return null;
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
  generation += 1;
  queue.length = 0;
  for (const timer of retries.values()) clearTimeout(timer);
  retries.clear();
  cache.clear();
  emit();
}

export function requestPreview(sourceId: string, source: MarketplaceSource, item: MarketplaceCatalogItem): void {
  const key = keyOf(sourceId, item.id);
  if (cache.has(key)) return;
  const gen = generation;
  cache.set(key, { status: 'loading' });
  emit();
  queue.push(() => {
    fetchPackage(source.url, item)
      .then((raw) => {
        if (gen !== generation) return;
        const pkg = sanitizePreviewPackage(raw);
        if (!pkg) throw new Error('Preview unavailable');
        cache.set(key, { status: 'ready', pkg });
      })
      .catch((e) => {
        if (gen !== generation) return;
        cache.set(key, { status: 'error', message: e instanceof Error ? e.message : 'Preview unavailable' });
        clearRetry(key);
        const timer = setTimeout(() => {
          retries.delete(key);
          if (gen !== generation) return;
          if (cache.get(key)?.status === 'error') {
            cache.delete(key);
            emit();
          }
        }, PREVIEW_RETRY_MS);
        retries.set(key, timer);
      })
      .finally(() => {
        active -= 1;
        if (gen === generation) emit();
        pump();
      });
  });
  pump();
}
