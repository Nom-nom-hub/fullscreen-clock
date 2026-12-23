import type { Design, Settings } from '../schema/types';
import { newId } from '../schema/defaults';

export function uniqueName(name: string, existing: Design[], ignoreId?: string): string {
  const names = new Set(existing.filter((d) => d.id !== ignoreId).map((d) => d.name.toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${name} ${i}`;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
  return `${name} ${Date.now()}`;
}

export interface ImportResolution {
  choice: 'replace' | 'keep' | 'skip';
  existingId?: string;
  expectedUpdatedAt?: string;
}

export interface ResolvedImport {
  designs: Design[];
  added: Design[];
  replaced: Design[];
  skipped: number;
  ids: (string | null)[];
}

/**
 * Apply explicit per-design choices to the current library: replace an existing design in
 * place, keep both with a unique name, or skip. The caller saves `designs` in one update.
 */
export function resolveImportDesigns(
  existing: Design[],
  designs: Design[],
  resolutions: ImportResolution[],
  now: string,
): ResolvedImport {
  const working = [...existing];
  const added: Design[] = [];
  const replaced: Design[] = [];
  const ids: (string | null)[] = [];
  let skipped = 0;
  // One design can never be replaced twice in the same batch; a later Replace becomes a Keep both copy.
  const replacedIds = new Set<string>();
  for (let i = 0; i < designs.length; i++) {
    const raw = designs[i];
    const res = resolutions[i] ?? { choice: 'keep' as const };
    if (res.choice === 'skip') {
      skipped++;
      ids.push(null);
      continue;
    }
    const alreadyReplaced = res.choice === 'replace' && !!res.existingId && replacedIds.has(res.existingId);
    const target = res.choice === 'replace' && res.existingId && !alreadyReplaced
      ? working.find((d) => d.id === res.existingId && d.origin !== 'builtin')
      : undefined;
    if (res.choice === 'replace' && res.existingId && !target && !alreadyReplaced) {
      // The design to replace vanished (for example, deleted in another window).
      // Do not silently add it as a new design or exceed the custom-design limit.
      skipped++;
      ids.push(null);
      continue;
    }
    if (target && res.expectedUpdatedAt && target.updatedAt !== res.expectedUpdatedAt) {
      // The target changed after the import was planned; never overwrite a newer edit.
      skipped++;
      ids.push(null);
      continue;
    }
    const d: Design = JSON.parse(JSON.stringify(raw));
    if (target) {
      const next: Design = {
        ...d,
        id: target.id,
        name: target.name,
        origin: target.origin,
        presetKey: undefined,
        createdAt: target.createdAt,
        updatedAt: now,
      };
      const idx = working.findIndex((x) => x.id === target.id);
      working[idx] = next;
      replacedIds.add(target.id);
      replaced.push(next);
      ids.push(next.id);
      continue;
    }
    if (!d.id || working.some((x) => x.id === d.id)) d.id = newId('design');
    const id = d.id;
    d.origin = 'imported';
    d.presetKey = undefined;
    d.name = uniqueName(d.name || 'Imported Design', working);
    d.updatedAt = now;
    working.push(d);
    added.push(d);
    ids.push(id);
  }
  return { designs: working, added, replaced, skipped, ids };
}

/**
 * Remap a backup bundle's saved settings to the final imported/replaced design ids and
 * drop references to designs that are missing or skipped.
 */
export function remapBundleSettings(
  settings: Settings,
  idMap: Map<string, string>,
  skippedIds: Set<string> | undefined,
  currentDefault: string | null,
  fallbackDesignId: string | undefined,
  exists: (id: string | null) => id is string,
): Settings {
  const mapId = (id: string | null | undefined): string | null => {
    if (!id) return null;
    if (idMap.has(id)) return idMap.get(id) ?? null;
    // A skipped bundle design must not resolve through a same-id design already in the library.
    if (skippedIds?.has(id)) return null;
    return id;
  };
  const mappedDefault = mapId(settings.defaultDesignId);
  const defaultDesignId = exists(mappedDefault) ? mappedDefault : currentDefault ?? fallbackDesignId ?? null;
  const assignments: Record<string, string> = {};
  for (const [key, value] of Object.entries(settings.monitors.assignments ?? {})) {
    const mapped = mapId(typeof value === 'string' ? value : null);
    if (exists(mapped)) assignments[key] = mapped;
  }
  const dayNight: Settings['monitors']['dayNight'] = {};
  for (const [key, schedule] of Object.entries(settings.monitors.dayNight ?? {})) {
    const day = mapId(schedule.dayDesignId);
    const night = mapId(schedule.nightDesignId);
    dayNight[key] = {
      ...schedule,
      dayDesignId: exists(day) ? day : null,
      nightDesignId: exists(night) ? night : null,
    };
  }
  const saved = (Array.isArray(settings.windows?.saved) ? settings.windows.saved : []).flatMap((w) => {
    if (!w || typeof w.designId !== 'string') return [];
    const mapped = mapId(w.designId);
    if (!exists(mapped)) return [];
    return [{ ...w, designId: mapped }];
  });
  return {
    ...settings,
    defaultDesignId,
    monitors: { ...settings.monitors, assignments, dayNight },
    windows: { ...settings.windows, saved },
  };
}
