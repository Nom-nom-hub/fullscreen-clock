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
    const store = [read('src/store/appStore.ts'), read('src/store/stateHydration.ts')].join('\n');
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

  it('PR #8 colour popover and Marketplace tabs are present', () => {
    const ui = read('src/components/ui.tsx');
    for (const marker of ['createPortal', 'btnRef', 'popRef', 'useLayoutEffect', 'className="colorfield-pop"']) {
      expect(ui, `ui.tsx must keep ${marker}`).toContain(marker);
    }
    const css = read('src/styles/app.css');
    for (const marker of ['position: fixed', 'z-index: 400', 'width: min(15rem, calc(100vw - 1rem))', 'max-height: calc(100vh - 1rem)', 'overflow-y: auto', '.mkt-tabs']) {
      expect(css, `app.css must keep ${marker}`).toContain(marker);
    }
    const mkt = read('src/marketplace/Marketplace.tsx');
    expect(mkt).toContain("type KindFilter = 'design' | 'plugin' | 'installed'");
    expect(mkt).toContain('Designs (${counts.design})');
    expect(mkt).toContain('Plugins (${counts.plugin})');
    expect(mkt).toContain('Installed (${counts.installed})');
    expect(mkt).not.toMatch(/KindFilter\s*=\s*[^;]*'all'/);
  });

  it('the Release workflow runs cargo test and npm test before building', () => {
    const release = read('.github/workflows/release.yml');
    const rustAt = release.indexOf('cargo test');
    const frontAt = release.indexOf('npm test');
    const buildAt = release.indexOf('npm run tauri build');
    expect(rustAt).toBeGreaterThan(-1);
    expect(frontAt).toBeGreaterThan(rustAt);
    expect(buildAt).toBeGreaterThan(frontAt);
  });
});
