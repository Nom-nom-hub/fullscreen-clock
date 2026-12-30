import type { Design, DesignVersion, MarketplaceData, Settings } from '../schema/types';

/**
 * Removes duplicate copies of the same design that differ only by a numeric name
 * suffix ("Studio Rose", "Studio Rose 2", ...). Older versions re-added a marketplace
 * item on every restart because the desktop app did not keep the installed list.
 */

/** Content identifier that ignores the fields that differ between two copies. */
export function designFingerprint(d: Design): string {
  const copy = JSON.parse(JSON.stringify(d)) as Partial<Design>;
  delete copy.id;
  delete copy.name;
  delete copy.createdAt;
  delete copy.updatedAt;
  delete copy.origin;
  delete copy.presetKey;
  return JSON.stringify(copy);
}

/** "Studio Rose 2" -> "studio rose". Names without a suffix stay as they are. */
export function baseNameKey(name: string): string {
  return name.trim().replace(/\s+\d+$/, '').trim().toLowerCase();
}

export function dedupeDesigns(
  designs: Design[],
  installed: MarketplaceData['installed']
): { designs: Design[]; remap: Map<string, string> } {
  const installedIds = new Set<string>();
  for (const it of installed ?? []) for (const id of it.designIds ?? []) installedIds.add(id);

  const groups = new Map<string, Design[]>();
  for (const d of designs) {
    // Only merge copies with the same ownership: user designs and built-ins must never be
    // dropped or merged into a marketplace copy that uninstall can remove.
    const owner = d.origin === 'user' ? 'user' : d.origin === 'builtin' ? 'builtin' : 'imported';
    const key = `${owner}|${baseNameKey(d.name)}|${designFingerprint(d)}`;
    const list = groups.get(key);
    if (list) list.push(d);
    else groups.set(key, [d]);
  }

  const drop = new Set<string>();
  const remap = new Map<string, string>();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    // Keep the copy the marketplace knows about, then a favourite, then the oldest.
    const keeper = list.find((d) => installedIds.has(d.id)) ?? list.find((d) => !/\s+\d+$/.test(d.name)) ?? list[0];
    for (const d of list) {
      if (d.id === keeper.id) continue;
      drop.add(d.id);
      remap.set(d.id, keeper.id);
    }
  }
  if (drop.size === 0) return { designs: designs.slice(), remap };

  const mapId = (id: string) => remap.get(id) ?? id;
  const unique = (ids: string[]) => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of ids) {
      const id = mapId(raw);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  };
  return {
    designs: designs.filter((d) => !drop.has(d.id)).map((d) => (remap.has(d.id) ? { ...d, id: mapId(d.id) } : d)),
    remap,
  };
}

/** Rewrite every reference to a removed duplicate so it points at the kept copy. */
export function applyDesignRemap(
  remap: Map<string, string>,
  refs: {
    settings: Settings;
    favorites: string[];
    collections: { id: string; designIds: string[] }[];
    history: DesignVersion[];
    installed?: MarketplaceData['installed'];
  }
): {
  settings: Settings;
  favorites: string[];
  collections: { id: string; designIds: string[] }[];
  history: DesignVersion[];
  installed?: MarketplaceData['installed'];
} {
  if (remap.size === 0) return refs;
  const mapId = (id: string) => remap.get(id) ?? id;
  const unique = (ids: string[]) => Array.from(new Set(ids.map(mapId)));

  const assignments: Record<string, string> = {};
  for (const [k, v] of Object.entries(refs.settings.monitors.assignments ?? {})) assignments[k] = mapId(v);
  const dayNight: Settings['monitors']['dayNight'] = {};
  for (const [k, s] of Object.entries(refs.settings.monitors.dayNight ?? {})) {
    dayNight[k] = {
      ...s,
      dayDesignId: s.dayDesignId ? mapId(s.dayDesignId) : s.dayDesignId,
      nightDesignId: s.nightDesignId ? mapId(s.nightDesignId) : s.nightDesignId,
    };
  }
  const savedWindows = (refs.settings.windows?.saved ?? []).map((w) => ({ ...w, designId: mapId(w.designId) }));
  const parked: Record<string, string> = {};
  for (const [k, v] of Object.entries(refs.settings.monitors.parked ?? {})) {
    parked[k] = typeof v === 'string' && v.startsWith('design:') ? `design:${mapId(v.slice(7))}` : v;
  }
  const settings: Settings = {
    ...refs.settings,
    defaultDesignId: refs.settings.defaultDesignId ? mapId(refs.settings.defaultDesignId) : refs.settings.defaultDesignId,
    monitors: { ...refs.settings.monitors, assignments, dayNight, parked },
    windows: { ...refs.settings.windows, saved: savedWindows },
  };
  return {
    settings,
    favorites: unique(refs.favorites),
    collections: refs.collections.map((c) => ({ ...c, designIds: unique(c.designIds ?? []) })),
    history: refs.history.map((v) => ({ ...v, designId: mapId(v.designId), design: { ...v.design, id: mapId(v.design.id) } })),
    installed: refs.installed?.map((it) => ({ ...it, designIds: unique(it.designIds ?? []) })),
  };
}
