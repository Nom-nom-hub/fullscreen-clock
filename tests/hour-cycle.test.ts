import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILTIN_PRESETS } from '../src/presets';
import { digitalTokens, resolveHourCycle } from '../src/clock/format';
import { getZonedParts } from '../src/clock/time';
import type { Design } from '../src/schema/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLOCK_TYPES = new Set(['digital-clock', 'flip-clock', 'timezone-clock']);

type DesignLike = Pick<Design, 'id' | 'elements'>;

function expectInherited(design: DesignLike, label: string) {
  for (const el of design.elements) {
    if (CLOCK_TYPES.has(el.type)) {
      expect(el.config.hourCycle, `${label} ${el.id}`).toBe('inherit');
    } else if (el.type === 'word-clock') {
      // Word clock keeps its historical `mode` key; "inherit" means it follows the app setting.
      expect(el.config.mode, `${label} ${el.id}`).toBe('inherit');
    } else if (el.type === 'binary-clock' && 'hourCycle' in el.config) {
      expect(el.config.hourCycle, `${label} ${el.id}`).toBe('inherit');
    }
  }
}

describe('hour cycle follows the app setting', () => {
  it('built-in presets leave the hour cycle to the app setting', () => {
    for (const d of BUILTIN_PRESETS) expectInherited(d, d.id);
  });

  it('marketplace designs leave the hour cycle to the app setting', () => {
    const dir = join(root, 'marketplace', 'submissions', 'designs');
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const pkg = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { design: DesignLike };
      expectInherited(pkg.design, f);
    }
  });

  it('marketplace starter template leaves the hour cycle to the app setting', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'marketplace', 'templates', 'design-submission.json'), 'utf8')) as { design: DesignLike };
    expectInherited(pkg.design, 'design-submission.json');
  });

  it('inherit resolves to the app setting and explicit choices still win', () => {
    expect(resolveHourCycle('inherit', '12h')).toBe('12h');
    expect(resolveHourCycle(undefined, '12h')).toBe('12h');
    expect(resolveHourCycle('24h', '12h')).toBe('24h');
    expect(resolveHourCycle('inherit', '24h')).toBe('24h');
  });

  it('12h tokens come out of an inherited cycle switch', () => {
    const parts = getZonedParts(Date.UTC(2026, 0, 2, 13, 5, 9, 0), 'UTC');
    const t = digitalTokens(parts, resolveHourCycle('inherit', '12h'));
    expect(t).toMatchObject({ hour: '01', minute: '05', use24: false, ampm: 'PM' });
  });
});
