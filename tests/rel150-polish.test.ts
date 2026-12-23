import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { savedWindowDisplayOptions } from '../src/services/monitors';
import type { MonitorLike } from '../src/services/monitors';
import { collectDesignVideoAssetIds } from '../src/services/videoBackground';
import type { Design } from '../src/schema/types';

const read = (p: string) => readFileSync(p, 'utf8');

const single: MonitorLike = { id: 0, name: 'This display', width: 1920, height: 1080, scaleFactor: 1, isPrimary: true, x: 0, y: 0 };
const second: MonitorLike = { id: 1, name: 'Studio display', width: 2560, height: 1440, scaleFactor: 1, isPrimary: false, x: 1920, y: 0 };

describe('1.5.0 quiet polish', () => {
  it('offers one display choice on a single display instead of two names for the same screen', () => {
    expect(savedWindowDisplayOptions([single])).toEqual([{ value: '', label: 'This display' }]);
    expect(savedWindowDisplayOptions([])).toEqual([{ value: '', label: 'This display' }]);
    expect(savedWindowDisplayOptions([{ ...single, name: 'Built-in display' }])).toEqual([{ value: '', label: 'Built-in display' }]);
    expect(savedWindowDisplayOptions([single, second])).toEqual([
      { value: '', label: 'Primary display' },
      { value: '0', label: 'This display' },
      { value: '1', label: 'Studio display' },
    ]);
  });

  it('Settings single-display saved windows card disables the fixed display picker and says so', () => {
    const src = read('src/settings/Settings.tsx');
    expect(src).toContain('savedWindowDisplayOptions(monitors)');
    expect(src).toContain('disabled={singleDisplay}');
    expect(src).toContain('Design, clock tone and always-on-top.');
    expect(src).toContain('Design, display, clock tone and always-on-top.');
    expect(src).toContain("{singleDisplay ? 'Saved windows reopen with the app in the Windows app. Each one has its own design, clock tone and always-on-top setting.' :");
    // The Select control really disables the native select, so keyboard and pointer users cannot open a fake second option.
    const ui = read('src/components/ui.tsx');
    expect(ui).toContain('disabled?: boolean');
    expect(ui).toContain('<select value={value} aria-label={ariaLabel} disabled={disabled}');
  });

  it('Library cards are groups with real buttons, not a fake button wrapping other buttons', () => {
    const src = [read('src/library/Library.tsx'), read('src/library/DesignCard.tsx'), read('src/library/LibraryDialogs.tsx')].join('\n');
    expect(src).toContain('role="group"');
    expect(src).toContain('aria-label={`${d.name} design`}');
    expect(src).not.toContain('role="button"\n              tabIndex={0}\n              aria-label={`${d.name} design`}');
    // The hover controls already appear on keyboard focus via :focus-within.
    expect(read('src/styles/app.css')).toContain('.design-card:focus-within .design-card-hover');
    // Card actions are real buttons with accessible names (IconButton and Button render <button>).
    expect(src).toContain('<IconButton label="Export JSON"');
    expect(src).toContain('<IconButton label="Add to collection"');
    expect(src).toContain('<Button variant="primary" size="sm" icon="studio"');
    const ui = read('src/components/ui.tsx');
    expect(ui).toContain('<button type="button" className={`btn btn-${variant} btn-${size} btn-icon');
    expect(ui).toContain('aria-label={label} title={label}');
    expect(ui).toContain('className={`btn btn-${variant} btn-${size} ${active ?')
  });

  it('saved windows on one display show the sole option even when an old numeric key is stored', () => {
    const src = read('src/settings/Settings.tsx');
    expect(src).toContain("value={singleDisplay ? '' : w.monitorKey ?? ''}");
  });

  it('video cleanup keeps files used only by saved variants', () => {
    const inspector = read('src/editor/Inspector.tsx');
    expect(inspector).toContain('collectDesignVideoAssetIds(d, refs)');
    const video = { type: 'video', src: 'asset://asset-var', source: 'file' };
    const design = {
      canvas: { background: { type: 'video', video } },
      variants: [{ background: { type: 'video', video: { ...video } } }],
    } as unknown as Design;
    expect(Array.from(collectDesignVideoAssetIds(design))).toEqual(['asset-var']);
  });

  it('backup and window failures are real errors, not hidden empty lists or duplicate toasts', () => {
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain('tryListClockWindows()');
    expect(settings).toContain('const list = await tryListClockWindows();');
    expect(settings).toContain('if (list === null) throw new Error');
    expect(settings).toContain("createBackup('manual', { silent: true })");
    expect(settings).toContain('restoreBackup(id, { silent: true, monitors })');
    const store = read('src/store/appStore.ts');
    expect(store).not.toContain("console.warn('listBackups failed', e);\n      return [];");
    const state = read('src/storage/state.ts');
    expect(state).toContain('listDesktopBackupsStrict');
    expect(state).toContain('deleteDesktopBackupStrict');
  });

  it('Library empty state tells search and filter misses apart from a truly empty library', () => {
    const src = read('src/library/Library.tsx');
    // 1.11.0 first-run polish keeps the two cases apart and gives each a clear next step.
    expect(src).toContain("query.trim() || filter !== 'all' || collectionId ? 'No designs match' : 'Your library is ready for its first design'");
    expect(src).toContain('Try a different search or filter, or start a blank design and build it your way.');
    expect(src).toContain('Make a blank design in Design Studio, import a file, or drop a .fsc share onto this window.');
    expect(src).toContain('Clear filters');
    expect(src).toContain('Import a file');
  });

  it('backup failures are shown in plain words instead of looking like no backups exist', () => {
    const src = read('src/settings/Settings.tsx');
    expect(src).toContain('Could not read your safety copies: {loadError}');
    expect(src).toContain("title: 'Backup failed'");
    expect(src).toContain("title: 'Restore failed'");
    expect(src).toContain('Your current setup was kept.');
    expect(src).toContain("title: 'Backup not deleted'");
    // A backup list failure no longer pretends the list is empty.
    expect(src).not.toContain('    } catch {\n      setItems([]);\n    }');
  });

  it('open clock window check failures show a plain message and a retry', () => {
    const src = read('src/settings/Settings.tsx');
    expect(src).toContain('Open clock windows could not be checked. Try again.');
    expect(src).toContain('setWindowError(true)');
    expect(src).toContain('onClick={() => { void refreshWindows(); }}>Refresh</Button>');
  });
});
