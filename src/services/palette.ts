import { SETTINGS_SECTIONS } from './navigate';

export type PaletteKind = 'design' | 'page' | 'action';

export type PaletteEnv = 'library' | 'studio' | 'utilities' | 'marketplace' | 'settings';

export interface PaletteDesign {
  id: string;
  name: string;
  origin?: string;
}

export interface PaletteContext {
  /** The page the user is on. The current page is never offered as a destination. */
  env: PaletteEnv;
  designs: PaletteDesign[];
  editorDesignId?: string | null;
  editorDirty?: boolean;
  editorBuiltin?: boolean;
  defaultDesignId?: string | null;
}

export interface PaletteItem {
  id: string;
  kind: PaletteKind;
  title: string;
  subtitle: string;
  icon: string;
  /** Raw accelerator shown on the right of the row, when the row has one. */
  shortcut?: string;
  keywords?: string[];
  /** The app command that runs when the row is chosen. */
  command: string;
  arg?: string;
}

export const PALETTE_PAGES: { env: PaletteEnv; title: string; icon: string; keywords: string[] }[] = [
  { env: 'library', title: 'Library', icon: 'library', keywords: ['designs', 'presets', 'home', 'collections'] },
  { env: 'studio', title: 'Design Studio', icon: 'studio', keywords: ['studio', 'editor', 'edit', 'canvas'] },
  { env: 'utilities', title: 'Utilities', icon: 'timer', keywords: ['timers', 'alarms', 'pomodoro', 'stopwatch'] },
  { env: 'marketplace', title: 'Marketplace', icon: 'grid', keywords: ['market', 'install', 'community', 'plugins'] },
  { env: 'settings', title: 'Settings', icon: 'settings', keywords: ['preferences', 'options', 'config'] },
];

/**
 * Build the palette rows for the current context. Pure: no store or DOM access,
 * so the context rules can be tested directly.
 */
export function buildPaletteItems(ctx: PaletteContext): PaletteItem[] {
  const items: PaletteItem[] = [];
  const inStudio = ctx.env === 'studio';
  const hasEditor = inStudio && !!ctx.editorDesignId;

  // Pages: never offer the page the user is already on.
  for (const page of PALETTE_PAGES) {
    if (page.env === ctx.env) continue;
    items.push({
      id: `page:${page.env}`,
      kind: 'page',
      title: page.title,
      subtitle: 'Page',
      icon: page.icon,
      command: 'page',
      arg: page.env,
      keywords: page.keywords,
    });
  }

  // Saved designs and built-in presets.
  for (const design of ctx.designs) {
    items.push({
      id: `design:${design.id}`,
      kind: 'design',
      title: design.name,
      subtitle: design.origin === 'builtin' ? 'Built-in preset' : 'Saved design',
      icon: 'studio',
      command: 'open-design',
      arg: design.id,
      keywords: ['design', 'open', 'studio', design.origin === 'builtin' ? 'preset' : 'saved'],
    });
  }

  const actions: PaletteItem[] = [];

  if (ctx.designs.length > 0) {
    actions.push({
      id: 'action:enter-clock',
      kind: 'action',
      title: 'Enter clock mode',
      subtitle: hasEditor ? 'Fullscreen clock with the design open in Studio' : 'Fullscreen clock with the default design',
      icon: 'play',
      shortcut: inStudio ? 'Mod+Enter' : undefined,
      command: 'enter-clock',
      keywords: ['clock', 'present', 'fullscreen', 'go', 'start', 'test'],
    });
  }

  actions.push({
    id: 'action:new-design',
    kind: 'action',
    title: 'New design',
    subtitle: 'Start a blank design in Studio',
    icon: 'plus',
    command: 'new-design',
    keywords: ['blank', 'create', 'add', 'untitled'],
  });

  if (hasEditor && ctx.editorDirty) {
    if (ctx.editorBuiltin) {
      actions.push({
        id: 'action:save',
        kind: 'action',
        title: 'Save as new design',
        subtitle: 'Built-in presets are copied, not overwritten',
        icon: 'save',
        shortcut: 'Mod+S',
        command: 'save',
        keywords: ['save', 'copy', 'preset'],
      });
    } else {
      actions.push({
        id: 'action:save',
        kind: 'action',
        title: 'Save design',
        subtitle: 'Save changes to the open design',
        icon: 'save',
        shortcut: 'Mod+S',
        command: 'save',
        keywords: ['save', 'changes', 'write'],
      });
    }
  }

  if (hasEditor) {
    actions.push({
      id: 'action:duplicate-design',
      kind: 'action',
      title: 'Duplicate design',
      subtitle: 'Save a copy and keep editing the copy',
      icon: 'copy',
      shortcut: 'Mod+Shift+S',
      command: 'save-as',
      keywords: ['duplicate', 'copy', 'clone', 'save as new', 'new copy'],
    });
  }

  actions.push(
    {
      id: 'action:export',
      kind: 'action',
      title: 'Export designs…',
      subtitle: 'Open the Library export dialog',
      icon: 'download',
      command: 'export',
      keywords: ['export', 'save file', 'portable', 'share', 'fsc'],
    },
    {
      id: 'action:import',
      kind: 'action',
      title: 'Import designs…',
      subtitle: 'Open the Library import file picker',
      icon: 'upload',
      command: 'import',
      keywords: ['import', 'open file', 'fsc', 'install'],
    },
    {
      id: 'action:backup',
      kind: 'action',
      title: 'Back up now',
      subtitle: 'Make a full backup safety copy',
      icon: 'save',
      command: 'backup',
      keywords: ['backup', 'full', 'safety', 'fscbackup'],
    },
    {
      id: 'action:restore',
      kind: 'action',
      title: 'Restore from a backup…',
      subtitle: 'Open the backup panel in Settings → Storage',
      icon: 'upload',
      command: 'restore',
      keywords: ['restore', 'backup', 'fscbackup', 'replace', 'merge'],
    }
  );

  for (const section of SETTINGS_SECTIONS) {
    actions.push({
      id: `settings:${section.id}`,
      kind: 'action',
      title: `Settings: ${section.label}`,
      subtitle: 'Settings section',
      icon: section.icon,
      command: 'settings-section',
      arg: section.id,
      keywords: ['settings', section.label.toLowerCase(), 'section', 'preferences'],
    });
  }

  actions.push(
    {
      id: 'action:shortcuts',
      kind: 'action',
      title: 'Keyboard shortcuts',
      subtitle: 'Open the searchable shortcuts sheet',
      icon: 'keyboard',
      shortcut: '?',
      command: 'shortcuts',
      keywords: ['keys', 'hotkeys', 'sheet', 'help', 'bindings'],
    },
    {
      id: 'action:help',
      kind: 'action',
      title: 'In-app help',
      subtitle: 'What each area is for, with links to the docs',
      icon: 'help',
      shortcut: 'F1',
      command: 'help',
      keywords: ['help', 'docs', 'guide', 'areas', 'manual'],
    }
  );

  items.push(...actions);
  return items;
}

function scorePaletteItem(item: PaletteItem, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 100;
  const tokens = q.split(/\s+/).filter(Boolean);
  const title = item.title.toLowerCase();
  const subtitle = (item.subtitle ?? '').toLowerCase();
  const keywords = (item.keywords ?? []).join(' ').toLowerCase();
  const haystack = `${title} ${subtitle} ${keywords} ${item.kind}`;
  for (const token of tokens) if (!haystack.includes(token)) return 0;
  let score = 10;
  if (title === q) score += 200;
  if (title.startsWith(q)) score += 120;
  if (tokens.every((token) => title.split(/\s+/).some((word) => word.startsWith(token)))) score += 90;
  if (title.includes(q)) score += 60;
  if (keywords.includes(q)) score += 30;
  if (subtitle.includes(q)) score += 15;
  for (const token of tokens) if (title.includes(token)) score += 4;
  return score;
}

/** Filter and rank rows for a query. An empty query keeps the incoming order. */
export function searchPalette(items: PaletteItem[], query: string): PaletteItem[] {
  if (!query.trim()) return items;
  const kindRank: Record<PaletteKind, number> = { design: 0, page: 1, action: 2 };
  return items
    .map((item, index) => ({ item, index, score: scorePaletteItem(item, query) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || kindRank[a.item.kind] - kindRank[b.item.kind] || a.index - b.index)
    .map((row) => row.item);
}

export const PALETTE_RECENT_KEY = 'fsc.palette.recent';
export const MAX_PALETTE_RECENTS = 6;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Most recently used palette row ids, newest first. Bad or missing data gives an empty list. */
export function loadRecentPaletteIds(storage?: StorageLike | null): string[] {
  const store = resolveStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(PALETTE_RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string').slice(0, MAX_PALETTE_RECENTS);
  } catch {
    return [];
  }
}

/** Move an id to the front of the recent list, save it, and return the new list. */
export function rememberPaletteId(id: string, storage?: StorageLike | null): string[] {
  const next = [id, ...loadRecentPaletteIds(storage).filter((x) => x !== id)].slice(0, MAX_PALETTE_RECENTS);
  const store = resolveStorage(storage);
  if (store) {
    try {
      store.setItem(PALETTE_RECENT_KEY, JSON.stringify(next));
    } catch {
      /* storage may be unavailable or full; recents are optional */
    }
  }
  return next;
}

/** Put recent rows first (in newest-first order) and keep every other row after them. */
export function orderPaletteWithRecents(
  items: PaletteItem[],
  recentIds: string[]
): { items: PaletteItem[]; recentCount: number } {
  const byId = new Map(items.map((item) => [item.id, item]));
  const recent: PaletteItem[] = [];
  const seen = new Set<string>();
  for (const id of recentIds) {
    const item = byId.get(id);
    if (item && !seen.has(id)) {
      recent.push(item);
      seen.add(id);
    }
  }
  return { items: [...recent, ...items.filter((item) => !seen.has(item.id))], recentCount: recent.length };
}
