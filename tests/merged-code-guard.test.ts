import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

/**
 * Guard against an old snapshot (for example a bulk docs push built from an older local
 * tree) silently landing on main and removing merged pull requests. PR #7 added duplicate
 * cleanup; PR #5 added state_extra. If either is missing, this test fails.
 */
describe('guard: merged PR code stays on main', () => {
  it('duplicate cleanup from PR #7 is present and wired into the store', () => {
    const dedupePath = join(root, 'src/services/dedupe.ts');
    expect(existsSync(dedupePath), 'src/services/dedupe.ts is missing').toBe(true);
    const dedupe = read('src/services/dedupe.ts');
    for (const fn of ['designFingerprint', 'baseNameKey', 'dedupeDesigns', 'applyDesignRemap']) {
      expect(dedupe, `dedupe.ts must export ${fn}`).toMatch(new RegExp(`export function ${fn}\\b`));
    }
    const store = read('src/store/appStore.ts');
    expect(store).toMatch(/import\s*\{[^}]*\bdedupeDesigns\b[^}]*\}\s*from\s*['"]\.\.\/services\/dedupe['"]/);
    expect(store).toMatch(/import\s*\{[^}]*\bapplyDesignRemap\b[^}]*\}\s*from\s*['"]\.\.\/services\/dedupe['"]/);
    expect(store).toMatch(/dedupeDesigns\(/);
    expect(store).toMatch(/applyDesignRemap\(/);
  });

  it('state_extra schema, its three Rust tests and open_in_studio from PR #5/#6 are present', () => {
    const db = read('src-tauri/src/db.rs');
    expect(db).toContain('CREATE TABLE IF NOT EXISTS state_extra');
    expect(db).toContain('PRAGMA user_version = 2');
    for (const test of [
      'whole_state_keeps_marketplace_and_other_extras',
      'migration_adds_state_extra_to_an_existing_v1_database',
      'migration_from_1_3_3_database_keeps_marketplace_record_across_restart',
    ]) {
      expect(db, `db.rs must keep Rust test ${test}`).toMatch(new RegExp(`fn ${test}\\s*\\(`));
    }
    const windows = read('src-tauri/src/commands/windows.rs');
    expect(windows).toMatch(/pub fn open_in_studio\b/);
    expect(read('src-tauri/src/lib.rs')).toMatch(/commands::windows::open_in_studio\b/);
  });

  it('the Release workflow runs cargo test before building', () => {
    const release = read('.github/workflows/release.yml');
    const testAt = release.indexOf('cargo test');
    const buildAt = release.indexOf('npm run tauri build');
    expect(testAt).toBeGreaterThan(-1);
    expect(buildAt).toBeGreaterThan(testAt);
  });
});
