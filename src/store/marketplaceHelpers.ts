import type { Design, InstalledMarketplaceItem, MarketplaceKind, MarketplacePackage } from '../schema/types';
import { newId } from '../schema/defaults';
import { sanitizeComponent, validateDesign } from '../schema/validate';
import { libraryCapacityError } from '../schema/portable';
import { baseNameKey, designFingerprint } from '../services/dedupe';
import { removeDesignFromSchedules } from '../services/dayNight';
import { uniqueName } from './importHelpers';
import type { AppState } from './appStore';

export type MarketplaceInstallResult =
  | { ok: true; patch: Pick<AppState, 'designs' | 'components' | 'marketplace'> }
  | { ok: false; error: string };

/** Validate and stage every design, component and shader in one downloaded marketplace package. */
export function applyMarketplacePackage(
  state: AppState,
  sourceId: string,
  catalogId: string,
  pkg: MarketplacePackage,
  now: string
): MarketplaceInstallResult {
  // Replacing an older install of the same item: drop the old contributions first.
  const prev = state.marketplace.installed.find((it) => it.sourceId === sourceId && it.catalogId === catalogId);
  let designs = state.designs;
  let components = state.components;
  let shaders = state.marketplace.shaders;
  let installed = state.marketplace.installed;
  if (prev) {
    // Keep any design that another install record still points at.
    const otherIds = new Set(installed.filter((it) => it.installId !== prev.installId).flatMap((it) => it.designIds ?? []));
    const dIds = new Set(prev.designIds.filter((id) => !otherIds.has(id)));
    const cIds = new Set(prev.componentIds);
    const sIds = new Set(prev.shaderIds);
    designs = designs.filter((d) => !(dIds.has(d.id) && d.origin === 'imported'));
    components = components.filter((c) => !cIds.has(c.id));
    shaders = shaders.filter((s) => !sIds.has(s.id));
    installed = installed.filter((it) => it.installId !== prev.installId);
  }

  const newDesigns: Design[] = [];
  const usedIds = new Set(designs.map((d) => d.id));
  const addDesign = (raw: unknown): string | null => {
    const res = validateDesign(raw);
    if (!res.ok || !res.design) return null;
    const d = res.design;
    // An identical copy already in the library (for example from an older version that
    // lost its installed record): adopt it instead of adding "Name 2".
    const fingerprint = designFingerprint(d);
    const baseKey = baseNameKey(d.name || 'Marketplace Design');
    const pool = [...designs, ...newDesigns];
    // Only adopt another marketplace copy. Built-ins and user designs stay untouched.
    const existing = pool.find((x) => x.origin === 'imported' && baseNameKey(x.name) === baseKey && designFingerprint(x) === fingerprint);
    if (existing) {
      if (existing.name !== d.name) {
        const target = uniqueName(d.name, pool, existing.id);
        const staged = newDesigns.findIndex((x) => x.id === existing.id);
        if (staged >= 0) newDesigns[staged] = { ...newDesigns[staged], name: target };
        else designs = designs.map((x) => (x.id === existing.id ? { ...x, name: target } : x));
      }
      return existing.id;
    }
    if (usedIds.has(d.id)) d.id = newId('design');
    usedIds.add(d.id);
    d.origin = 'imported';
    d.presetKey = undefined;
    d.updatedAt = now;
    d.name = uniqueName(d.name || 'Marketplace Design', [...designs, ...newDesigns]);
    newDesigns.push(d);
    return d.id;
  };

  const designIds: string[] = [];
  const componentIds: string[] = [];
  const shaderIds: string[] = [];

  if (pkg.kind === 'design') {
    const id = addDesign(pkg.design);
    if (id) designIds.push(id);
  } else {
    for (const raw of pkg.designs ?? []) {
      const id = addDesign(raw);
      if (id) designIds.push(id);
    }
    const usedComp = new Set(components.map((c) => c.id));
    for (const raw of pkg.components ?? []) {
      const c = sanitizeComponent(raw, 'plugin', pkg.id);
      if (!c) continue;
      c.source = 'plugin';
      c.pluginId = pkg.id;
      if (usedComp.has(c.id)) c.id = newId('cmp');
      usedComp.add(c.id);
      componentIds.push(c.id);
      components = [...components, c];
    }
    const usedShader = new Set(shaders.map((s) => s.id));
    for (const s of pkg.shaders ?? []) {
      if (usedShader.has(s.id)) continue;
      usedShader.add(s.id);
      shaderIds.push(s.id);
      shaders = [...shaders, s];
    }
  }

  if (designIds.length + componentIds.length + shaderIds.length === 0) {
    return { ok: false, error: 'This package has no installable content.' };
  }
  const customCount = designs.filter((d) => d.origin !== 'builtin').length;
  const capacity = libraryCapacityError(customCount, newDesigns.length);
  if (capacity) return { ok: false, error: capacity };

  const record: InstalledMarketplaceItem = {
    installId: newId('mkt'),
    catalogId: pkg.id,
    sourceId,
    kind: pkg.kind as MarketplaceKind,
    name: pkg.name,
    version: pkg.version,
    installedAt: now,
    designIds,
    componentIds,
    shaderIds,
  };
  return {
    ok: true,
    patch: {
      designs: [...designs, ...newDesigns],
      components,
      marketplace: { ...state.marketplace, installed: [...installed, record], shaders },
    },
  };
}

/** Remove one installed item and clear every reference it owned; shared designs stay. */
export function uninstallMarketplacePatch(state: AppState, installId: string): Pick<AppState, 'designs' | 'components' | 'favorites' | 'collections' | 'settings' | 'marketplace'> | null {
  const m = state.marketplace;
  const rec = m.installed.find((it) => it.installId === installId);
  if (!rec) return null;
  const dIds = new Set(rec.designIds);
  const cIds = new Set(rec.componentIds);
  const sIds = new Set(rec.shaderIds);
  // A shared design (also used by another installed item) stays in the library.
  const shared = new Set(m.installed.filter((it) => it.installId !== installId).flatMap((it) => it.designIds ?? []));
  const removedDesignIds = new Set(state.designs.filter((d) => dIds.has(d.id) && !shared.has(d.id) && d.origin === 'imported').map((d) => d.id));
  const assignments = { ...state.settings.monitors.assignments };
  for (const k of Object.keys(assignments)) if (removedDesignIds.has(assignments[k])) delete assignments[k];
  return {
    designs: state.designs.filter((d) => !removedDesignIds.has(d.id)),
    components: state.components.filter((c) => !cIds.has(c.id)),
    favorites: state.favorites.filter((f) => !removedDesignIds.has(f)),
    collections: state.collections.map((c) => ({ ...c, designIds: c.designIds.filter((x) => !removedDesignIds.has(x)) })),
    settings: {
      ...state.settings,
      monitors: {
        ...state.settings.monitors,
        assignments,
        dayNight: Array.from(removedDesignIds).reduce((map, id) => removeDesignFromSchedules(map, id), state.settings.monitors.dayNight),
      },
    },
    marketplace: { ...m, installed: m.installed.filter((it) => it.installId !== installId), shaders: m.shaders.filter((s) => !sIds.has(s.id)) },
  };
}

