import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'marketplace', 'submissions', 'designs');

type Pkg = { id: string; design: unknown };

/** Chromatic colors (hex/rgba) with their alpha dropped, as a sorted signature. */
function colorSignature(design: unknown): string {
  const s = JSON.stringify(design);
  const out = new Set<string>();
  for (const m of s.matchAll(/#([0-9a-fA-F]{6})\b/g)) {
    const r = parseInt(m[1].slice(0, 2), 16) / 255;
    const g = parseInt(m[1].slice(2, 4), 16) / 255;
    const b = parseInt(m[1].slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (sat >= 0.2 && max >= 0.08) out.add(m[1].toLowerCase());
  }
  return Array.from(out).sort().join(',');
}

describe('themed marketplace designs look different in every palette', () => {
  const families = new Map<string, Array<{ id: string; sig: string }>>();
  for (const f of readdirSync(dir).filter((x) => /^fc-.*-(fern|lagoon|indigo|rose)\.json$/.test(x))) {
    const pkg = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Pkg;
    const family = pkg.id.replace(/^fc-/, '').replace(/-(fern|lagoon|indigo|rose)$/, '');
    const list = families.get(family) ?? [];
    list.push({ id: pkg.id, sig: colorSignature(pkg.design) });
    families.set(family, list);
  }

  it('covers all 12 families with 4 palettes each', () => {
    expect(families.size).toBe(12);
    for (const list of families.values()) expect(list.length).toBe(4);
  });

  it('no two palettes in a family share the same colours', () => {
    for (const [family, list] of families) {
      const sigs = new Set(list.map((x) => x.sig));
      expect(sigs.size, `${family} has visually identical palettes`).toBe(list.length);
    }
  });
});
