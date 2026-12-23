/**
 * Three-way merge for persisted app state. Used when a save is rejected by the
 * SQLite revision lock: `base` is the snapshot that was sent, `local` is the
 * state now in this window (which may hold edits made during the save), and
 * `remote` is the newer snapshot loaded from storage.
 */

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function clone<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

function eq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function isIdArray(v: unknown): v is Array<Record<string, unknown>> {
  return Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string');
}

function mergeStringSets(base: string[], local: string[], remote: string[]): string[] {
  const b = new Set(base);
  const l = new Set(local);
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string) => {
    if (seen.has(s)) return;
    seen.add(s);
    out.push(s);
  };
  for (const s of remote) {
    const removedByLocal = b.has(s) && !l.has(s);
    if (!removedByLocal) push(s);
  }
  for (const s of local) {
    if (!b.has(s) && l.has(s)) push(s);
  }
  return out;
}

function mergeIdArrays(
  base: Array<Record<string, unknown>>,
  local: Array<Record<string, unknown>>,
  remote: Array<Record<string, unknown>>
): Array<Record<string, unknown>> {
  const b = new Map(base.map((x) => [String(x.id), x]));
  const l = new Map(local.map((x) => [String(x.id), x]));
  const r = new Map(remote.map((x) => [String(x.id), x]));
  const order: string[] = [];
  const seen = new Set<string>();
  for (const id of [...r.keys(), ...l.keys()]) {
    if (seen.has(id)) continue;
    seen.add(id);
    order.push(id);
  }
  const out: Array<Record<string, unknown>> = [];
  for (const id of order) {
    const inB = b.has(id);
    const inL = l.has(id);
    const inR = r.has(id);
    const bv = b.get(id);
    const lv = l.get(id);
    const rv = r.get(id);
    if (inR && !inL) {
      // Local deleted the item. Remove it only when remote did not change it.
      if (inB && eq(rv, bv)) continue;
      out.push(clone(rv!) as Record<string, unknown>);
      continue;
    }
    if (inL && !inR) {
      // Remote deleted the item. Drop it only when local did not change it.
      if (inB && eq(lv, bv)) continue;
      out.push(clone(lv!) as Record<string, unknown>);
      continue;
    }
    if (inL && inR) {
      if (!inB) {
        out.push(clone(eq(lv, rv) ? rv : lv) as Record<string, unknown>);
      } else {
        out.push(threeWayMerge(bv, lv, rv) as Record<string, unknown>);
      }
    }
  }
  return out;
}

function mergeArrays(base: unknown[], local: unknown[], remote: unknown[]): unknown[] {
  if (isStringArray(base) && isStringArray(local) && isStringArray(remote)) {
    return mergeStringSets(base, local, remote);
  }
  if (isIdArray(base) && isIdArray(local) && isIdArray(remote)) {
    return mergeIdArrays(base, local, remote);
  }
  // Conflicting non-keyed arrays: the local edit made after the snapshot wins.
  return clone(local);
}

function mergeObjects(
  base: Record<string, unknown>,
  local: Record<string, unknown>,
  remote: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  for (const k of keys) {
    const inB = k in base;
    const inL = k in local;
    const inR = k in remote;
    if (!inL && !inR) continue;
    if (!inL) {
      // Local removed the key. Keep a remote change, otherwise keep it removed.
      if (inR && !(inB && eq(remote[k], base[k]))) out[k] = clone(remote[k]);
      continue;
    }
    if (!inR) {
      // Remote removed the key. Keep a local change, otherwise keep it removed.
      if (!inB || !eq(local[k], base[k])) out[k] = clone(local[k]);
      continue;
    }
    out[k] = threeWayMerge(inB ? base[k] : undefined, local[k], remote[k]);
  }
  return out;
}

export function threeWayMerge(base: unknown, local: unknown, remote: unknown): unknown {
  if (eq(local, base)) return clone(remote);
  if (eq(remote, base)) return clone(local);
  if (isObj(base) && isObj(local) && isObj(remote)) return mergeObjects(base, local, remote);
  if (Array.isArray(base) && Array.isArray(local) && Array.isArray(remote)) return mergeArrays(base, local, remote);
  return clone(local);
}
