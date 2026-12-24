import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_SHORTCUTS } from '../src/schema/defaults';
import {
  SHORTCUT_AREAS,
  SHORTCUT_ENTRIES,
  filterShortcuts,
  formatAccel,
  shortcutEntries,
} from '../src/services/shortcuts';
import {
  MAX_PALETTE_RECENTS,
  PALETTE_RECENT_KEY,
  buildPaletteItems,
  loadRecentPaletteIds,
  orderPaletteWithRecents,
  rememberPaletteId,
  searchPalette,
  type PaletteContext,
  type StorageLike,
} from '../src/services/palette';
import { SETTINGS_SECTIONS, peekSettingsSection, rememberSettingsSection, takeSettingsSection } from '../src/services/navigate';
import {
  FOCUSABLE_SELECTOR,
  createFocusReturn,
  isTypingTarget,
  moveListIndex,
  trapFocusKey,
  type FocusableLike,
} from '../src/services/focusTrap';
import { HELP_AREAS, helpAreaUrl } from '../src/services/help';
import { CommandPalette } from '../src/components/CommandPalette';
import { ShortcutsSheet } from '../src/components/ShortcutsSheet';
import { HelpAreasList, HelpScreen } from '../src/components/HelpScreen';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8');

const DESIGNS = [
  { id: 'preset-minimal', name: 'Minimal', origin: 'builtin' },
  { id: 'design-mine', name: 'My Evening Clock', origin: 'user' },
];

const ctx = (patch: Partial<PaletteContext> = {}): PaletteContext => ({
  env: 'library',
  designs: DESIGNS,
  editorDesignId: null,
  editorDirty: false,
  editorBuiltin: false,
  defaultDesignId: 'preset-minimal',
  ...patch,
});

const findItem = (items: ReturnType<typeof buildPaletteItems>, id: string) => items.find((item) => item.id === id);

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key)! : null),
    setItem: (key, value) => void data.set(key, value),
  };
}

describe('1.14.0 palette search across designs, pages and actions', () => {
  it('searches saved designs, pages and actions with live filtering', () => {
    const items = buildPaletteItems(ctx());
    expect(searchPalette(items, 'evening').map((item) => item.id)).toEqual(['design:design-mine']);
    expect(searchPalette(items, 'marketplace').map((item) => item.id)).toContain('page:marketplace');
    expect(searchPalette(items, 'new design').map((item) => item.id)).toContain('action:new-design');
    expect(searchPalette(items, 'back up').map((item) => item.id)).toContain('action:backup');
    expect(searchPalette(items, 'accessibility').map((item) => item.id)).toContain('settings:accessibility');
    expect(searchPalette(items, 'zzzz-no-such-row')).toEqual([]);
  });

  it('ranks an exact title first and keeps every page except the current one', () => {
    const items = buildPaletteItems(ctx({ env: 'library' }));
    expect(searchPalette(items, 'Utilities')[0].id).toBe('page:utilities');
    expect(findItem(items, 'page:library')).toBeUndefined();
    expect(findItem(items, 'page:studio')?.title).toBe('Design Studio');
    expect(new Set(items.filter((item) => item.kind === 'page').map((item) => item.arg))).toEqual(
      new Set(['studio', 'utilities', 'marketplace', 'settings'])
    );
  });

  it('offers every Settings section as an action', () => {
    const items = buildPaletteItems(ctx());
    for (const section of SETTINGS_SECTIONS) {
      expect(findItem(items, `settings:${section.id}`)).toMatchObject({
        command: 'settings-section',
        arg: section.id,
        title: `Settings: ${section.label}`,
      });
    }
  });

  it('shows each row shortcut only when the row has one', () => {
    const items = buildPaletteItems(ctx({ env: 'studio', editorDesignId: 'design-mine', editorDirty: true }));
    expect(findItem(items, 'action:save')?.shortcut).toBe('Mod+S');
    expect(findItem(items, 'action:save-as')).toBeUndefined();
    expect(findItem(items, 'action:duplicate-design')?.shortcut).toBe('Mod+Shift+S');
    expect(findItem(items, 'action:enter-clock')?.shortcut).toBe('Mod+Enter');
    expect(findItem(items, 'action:shortcuts')?.shortcut).toBe('?');
    expect(findItem(items, 'action:help')?.shortcut).toBe('F1');
    expect(findItem(items, 'action:new-design')?.shortcut).toBeUndefined();
    expect(findItem(items, 'design:design-mine')?.shortcut).toBeUndefined();
  });

  it('recent items come first when the box is empty, and are skipped in search results', () => {
    const items = buildPaletteItems(ctx());
    const ordered = orderPaletteWithRecents(items, ['design:design-mine', 'action:help', 'missing-id']);
    expect(ordered.recentCount).toBe(2);
    expect(ordered.items.slice(0, 2).map((item) => item.id)).toEqual(['design:design-mine', 'action:help']);
    expect(ordered.items).toHaveLength(items.length);
    const searched = searchPalette(items, 'minimal');
    expect(searched[0].id).toBe('design:preset-minimal');
  });
});

describe('1.14.0 palette context rules', () => {
  it('never offers Save when there is nothing to save, and offers it only after an edit in Studio', () => {
    expect(findItem(buildPaletteItems(ctx()), 'action:save')).toBeUndefined();
    expect(findItem(buildPaletteItems(ctx({ env: 'studio', editorDesignId: 'design-mine', editorDirty: false })), 'action:save')).toBeUndefined();
    expect(findItem(buildPaletteItems(ctx({ env: 'studio', editorDesignId: 'design-mine', editorDirty: true })), 'action:save')?.title).toBe('Save design');
    // Editing a built-in preset saves a new copy, never the preset itself.
    const builtin = buildPaletteItems(ctx({ env: 'studio', editorDesignId: 'preset-minimal', editorDirty: true, editorBuiltin: true }));
    expect(findItem(builtin, 'action:save')?.title).toBe('Save as new design');
  });

  it('hides the current page, so there is no “Back to Studio” while already in Studio', () => {
    const studio = buildPaletteItems(ctx({ env: 'studio', editorDesignId: 'design-mine' }));
    expect(findItem(studio, 'page:studio')).toBeUndefined();
    expect(findItem(studio, 'page:library')).toBeDefined();
    const inLibrary = buildPaletteItems(ctx({ env: 'library' }));
    expect(findItem(inLibrary, 'page:library')).toBeUndefined();
    expect(findItem(inLibrary, 'page:studio')).toBeDefined();
  });

  it('shows Studio-only actions only in Studio with an open design', () => {
    expect(findItem(buildPaletteItems(ctx()), 'action:duplicate-design')).toBeUndefined();
    expect(findItem(buildPaletteItems(ctx({ env: 'studio', editorDesignId: null })), 'action:duplicate-design')).toBeUndefined();
    expect(findItem(buildPaletteItems(ctx({ env: 'studio', editorDesignId: 'design-mine' })), 'action:duplicate-design')).toBeDefined();
  });

  it('hides Enter clock mode when there is no design to show', () => {
    expect(findItem(buildPaletteItems(ctx({ designs: [] })), 'action:enter-clock')).toBeUndefined();
    expect(findItem(buildPaletteItems(ctx()), 'action:enter-clock')).toBeDefined();
  });
});

describe('1.14.0 palette recents and focus', () => {
  it('stores recent ids newest first, deduplicated and capped', () => {
    const storage = fakeStorage();
    for (let i = 0; i < MAX_PALETTE_RECENTS + 3; i += 1) rememberPaletteId(`row:${i}`, storage);
    rememberPaletteId('row:2', storage);
    const recents = loadRecentPaletteIds(storage);
    expect(recents[0]).toBe('row:2');
    expect(recents).toHaveLength(MAX_PALETTE_RECENTS);
    expect(new Set(recents).size).toBe(recents.length);
    expect(JSON.parse(storage.data.get(PALETTE_RECENT_KEY) ?? '[]')).toEqual(recents);
    storage.setItem(PALETTE_RECENT_KEY, 'not json');
    expect(loadRecentPaletteIds(storage)).toEqual([]);
  });

  it('Escape closes the palette and focus returns to the element it came from', () => {
    let focused = 0;
    const previous: FocusableLike = { focus: () => void (focused += 1) };
    const focusReturn = createFocusReturn(previous);
    // Opening stores the active element; closing (Escape) runs restore once.
    expect(focusReturn.restore()).toBe(true);
    expect(focusReturn.restore()).toBe(false);
    expect(focused).toBe(1);
    expect(createFocusReturn(null).restore()).toBe(false);

    const palette = read('src/components/CommandPalette.tsx');
    expect(palette).toContain("if (e.key !== 'Escape') return;");
    expect(palette).toContain('createFocusReturn');
    expect(palette).toContain('focusRef.current?.restore();');
    expect(palette).toContain("if (e.key === 'Tab')");
    expect(palette).toContain('aria-modal="true"');
  });

  it('keeps a requested Settings section across the StrictMode double initializer', () => {
    rememberSettingsSection('accessibility');
    // StrictMode calls useState initializers twice in development; peeking must not consume the section.
    expect(peekSettingsSection()).toBe('accessibility');
    expect(peekSettingsSection()).toBe('accessibility');
    expect(takeSettingsSection()).toBe('accessibility');
    expect(takeSettingsSection()).toBeNull();
    const settings = read('src/settings/Settings.tsx');
    expect(settings).toContain('peekSettingsSection()');
    expect(settings).toContain('const pending = takeSettingsSection();');
  });

  it('traps Tab inside the dialog and wraps at both ends', () => {
    const first: FocusableLike & { id: string } = { id: 'first', focus: () => void (active = first) };
    const last: FocusableLike & { id: string } = { id: 'last', focus: () => void (active = last) };
    let active: FocusableLike | null = last;
    const container = { querySelectorAll: (selector: string) => (selector === FOCUSABLE_SELECTOR ? [first, last] : []) };
    let prevented = 0;
    expect(trapFocusKey(container, { key: 'Tab', preventDefault: () => void (prevented += 1) }, last)).toBe(true);
    expect(active).toBe(first);
    expect(prevented).toBe(1);
    expect(trapFocusKey(container, { key: 'Tab', shiftKey: true, preventDefault: () => void (prevented += 1) }, first)).toBe(true);
    expect(active).toBe(last);
    // A Tab in the middle of the list is left to the browser.
    expect(trapFocusKey(container, { key: 'Tab', preventDefault: () => void (prevented += 1) }, first)).toBe(false);
    expect(prevented).toBe(2);
    expect(moveListIndex(0, 3, -1)).toBe(2);
    expect(moveListIndex(2, 3, 1)).toBe(0);
    expect(moveListIndex(0, 0, 1)).toBe(0);
  });

  it('knows when the user is typing and keeps the palette shortcut separate', () => {
    expect(isTypingTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isTypingTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTypingTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);

    const app = read('src/app/App.tsx');
    // Ctrl+K is handled before the typing check; ? and F1 are handled after it.
    const ctrlK = app.indexOf("key === 'k'");
    const typingCheck = app.indexOf('if (isTypingTarget(e.target)) return;');
    expect(ctrlK).toBeGreaterThan(-1);
    expect(typingCheck).toBeGreaterThan(ctrlK);
    expect(app).toContain('Search designs, pages and actions…');
    expect(app).toContain('Ctrl K');
  });
});

describe('1.14.0 shortcuts sheet covers every registered shortcut', () => {
  it('has a list entry for every DEFAULT_SHORTCUTS shortcut (fails when a new shortcut is added without one)', () => {
    const listed = new Map(SHORTCUT_ENTRIES.map((entry) => [entry.id, entry]));
    for (const shortcut of DEFAULT_SHORTCUTS) {
      const entry = listed.get(shortcut.id);
      expect(entry, `missing shortcut entry for ${shortcut.id}`).toBeDefined();
      expect(entry?.label.length).toBeGreaterThan(2);
      expect(entry?.accel.length).toBeGreaterThan(0);
    }
  });

  it('has unique ids, every area populated, and applies saved overrides', () => {
    const ids = SHORTCUT_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const area of SHORTCUT_AREAS) {
      expect(SHORTCUT_ENTRIES.some((entry) => entry.area === area), `area ${area} is empty`).toBe(true);
    }
    const custom = shortcutEntries([{ id: 'open-clock', label: 'Open fullscreen clock (global)', accel: 'Mod+Shift+O', scope: 'global' }]);
    expect(custom.find((entry) => entry.id === 'open-clock')?.accel).toBe('Mod+Shift+O');
    expect(custom.find((entry) => entry.id === 'save')?.accel).toBe('Mod+S');
    expect(formatAccel('Mod+Shift+S')).toBe('Ctrl + Shift + S');
  });

  it('filters by key or action name', () => {
    const entries = shortcutEntries(DEFAULT_SHORTCUTS);
    expect(filterShortcuts(entries, 'undo').map((entry) => entry.id)).toContain('undo');
    expect(filterShortcuts(entries, 'Ctrl+K').map((entry) => entry.id)).toEqual(['palette']);
    expect(filterShortcuts(entries, 'Escape').map((entry) => entry.id)).toEqual(expect.arrayContaining(['exit', 'clock-exit']));
    expect(filterShortcuts(entries, 'backspace').map((entry) => entry.id)).toContain('delete');
    expect(filterShortcuts(entries, 'nothing-like-this')).toEqual([]);
  });

  it('renders the sheet grouped by area with every shortcut and a searchable empty state', () => {
    const markup = renderToStaticMarkup(<ShortcutsSheet open onClose={() => undefined} shortcuts={DEFAULT_SHORTCUTS} />);
    for (const area of SHORTCUT_AREAS) expect(markup).toContain(area);
    for (const entry of SHORTCUT_ENTRIES) {
      expect(markup, `sheet is missing ${entry.id}`).toContain(entry.label);
      expect(markup).toContain(formatAccel(entry.accel));
    }
    const filtered = renderToStaticMarkup(<ShortcutsSheet open onClose={() => undefined} shortcuts={DEFAULT_SHORTCUTS} initialQuery="undo" />);
    expect(filtered).toContain('Undo');
    expect(filtered).not.toContain('Exit clock mode');
    const empty = renderToStaticMarkup(<ShortcutsSheet open onClose={() => undefined} shortcuts={DEFAULT_SHORTCUTS} initialQuery="zzzz" />);
    expect(empty).toContain('No shortcuts match');
  });
});

describe('1.14.0 palette rendering', () => {
  it('shows recent rows first with their shortcut keys', () => {
    const items = buildPaletteItems(ctx({ env: 'studio', editorDesignId: 'design-mine', editorDirty: true }));
    const markup = renderToStaticMarkup(
      <CommandPalette open items={items} recentIds={['design:design-mine', 'action:save']} onClose={() => undefined} onRun={() => undefined} />
    );
    expect(markup).toContain('Recent');
    expect(markup.indexOf('My Evening Clock')).toBeLessThan(markup.indexOf('Minimal'));
    expect(markup.indexOf('My Evening Clock')).toBeLessThan(markup.indexOf('Save design'));
    expect(markup).toContain('Ctrl + S');
    expect(markup).toContain('Ctrl + Shift + S');
    expect(markup).toContain('aria-modal="true"');
  });

  it('shows a plain no-matches state for an unmatched query', () => {
    const items = buildPaletteItems(ctx());
    const markup = renderToStaticMarkup(
      <CommandPalette open items={items} recentIds={[]} onClose={() => undefined} onRun={() => undefined} initialQuery="no-such-command" />
    );
    expect(markup).toContain('No matches for');
    expect(markup).toContain('no-such-command');
  });

  it('opens with no animation class when reduced motion is requested', () => {
    const items = buildPaletteItems(ctx());
    const markup = renderToStaticMarkup(
      <CommandPalette open items={items} recentIds={[]} onClose={() => undefined} onRun={() => undefined} reducedMotion />
    );
    expect(markup).toContain('palette-backdrop no-motion');
    const css = read('src/styles/app.css');
    expect(css).toContain(".palette-backdrop.no-motion .palette-panel");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});

describe('1.14.0 in-app help screen', () => {
  it('renders each area with a plain summary and a matching docs link', () => {
    const markup = renderToStaticMarkup(<HelpAreasList />);
    expect(HELP_AREAS.map((area) => area.id)).toEqual(['library', 'studio', 'clock-mode', 'displays', 'utilities', 'marketplace', 'settings']);
    for (const area of HELP_AREAS) {
      expect(markup).toContain(area.name);
      expect(markup).toContain(area.summary);
      expect(markup).toContain(helpAreaUrl(area));
      expect(helpAreaUrl(area)).toMatch(/^https:\/\/github\.com\/Nom-nom-hub\/fullscreen-clock\/blob\/main\/docs\//);
    }
  });

  it('opens as a dialog with every area and closes with Escape', () => {
    const markup = renderToStaticMarkup(<HelpScreen open onClose={() => undefined} />);
    expect(markup).toContain('In-app help');
    expect(markup).toContain('aria-modal="true"');
    for (const area of HELP_AREAS) expect(markup).toContain(area.name);
    const source = read('src/components/HelpScreen.tsx');
    expect(source).toContain("if (e.key !== 'Escape') return;");
    expect(source).toContain('createFocusReturn');
    expect(source).toContain('focusRef.current?.restore();');
  });

  it('is reachable from the palette, the top bar, the shortcuts sheet and Settings', () => {
    const items = buildPaletteItems(ctx());
    expect(findItem(items, 'action:help')).toMatchObject({ command: 'help', shortcut: 'F1' });
    expect(read('src/app/App.tsx')).toContain('<HelpScreen open={helpOpen}');
    expect(read('src/components/ShortcutsSheet.tsx')).toContain('In-app help');
    expect(read('src/settings/Settings.tsx')).toContain('<ShortcutsSheet open={sheetOpen}');
  });
});
