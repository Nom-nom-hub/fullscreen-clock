import { SCHEMA_VERSION } from './types';
import { validateDesign } from './validate';
import type { Design } from './types';

/**
 * Migrate raw design data from older schema versions to the current one.
 * Migration is pure data transformation. Unknown versions are rejected by validateDesign.
 */
export function migrateDesign(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const obj = { ...(raw as Record<string, unknown>) };
  let version = typeof obj.version === 'number' ? obj.version : 1;

  // v0 (pre-versioned prototypes): no version field, canvas.background.value
  if (version === 0 || typeof obj.version !== 'number') {
    obj.version = 1;
    version = 1;
  }

  // 1.9.0: v1 -> v2 adds optional responsive layout rules. Existing positions, styles,
  // config, variants and assets stay untouched; classes without rules use fallback scaling.
  if (version === 1) {
    obj.version = 2;
    version = 2;
  }

  if (version > SCHEMA_VERSION) return obj; // validateDesign reports it
  return obj;
}

export function loadDesign(raw: unknown): { ok: boolean; design?: Design; errors: string[]; warnings: string[] } {
  const migrated = migrateDesign(raw);
  return validateDesign(migrated);
}
