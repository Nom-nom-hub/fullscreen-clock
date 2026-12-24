import { DEFAULT_SHORTCUTS } from '../schema/defaults';
import type { ShortcutMap } from '../schema/types';

/** Areas used to group the shortcuts sheet. */
export type ShortcutArea = 'Studio' | 'Clock Mode' | 'Library' | 'General';

export const SHORTCUT_AREAS: ShortcutArea[] = ['Studio', 'Clock Mode', 'Library', 'General'];

export interface ShortcutEntry {
  id: string;
  label: string;
  /** Raw accelerator, for example `Mod+K` or `Escape`. */
  accel: string;
  area: ShortcutArea;
  /** Extra key names or spellings that should find this row. */
  aliases?: string[];
  note?: string;
}

/**
 * The one list behind the shortcuts sheet. It contains the configurable
 * shortcuts from `DEFAULT_SHORTCUTS` plus every fixed shortcut in the app.
 * A test fails when a registered shortcut (DEFAULT_SHORTCUTS) has no entry here.
 */
export const SHORTCUT_ENTRIES: ShortcutEntry[] = [
  // Studio
  { id: 'exit', label: 'Exit fullscreen / back', accel: 'Escape', area: 'Studio', note: 'In Studio: leave a field, leave preview, or clear the selection.' },
  { id: 'fullscreen', label: 'Test fullscreen', accel: 'Mod+Enter', area: 'Studio', note: 'Opens clock mode with the design open in Studio.' },
  { id: 'save', label: 'Save design', accel: 'Mod+S', area: 'Studio' },
  { id: 'save-as', label: 'Save as new', accel: 'Mod+Shift+S', area: 'Studio' },
  { id: 'undo', label: 'Undo', accel: 'Mod+Z', area: 'Studio' },
  { id: 'redo', label: 'Redo', accel: 'Mod+Y', area: 'Studio' },
  { id: 'redo-alt', label: 'Redo (alternate)', accel: 'Mod+Shift+Z', area: 'Studio' },
  { id: 'duplicate', label: 'Duplicate element', accel: 'Mod+D', area: 'Studio' },
  { id: 'delete', label: 'Delete element', accel: 'Delete', area: 'Studio', aliases: ['Backspace'] },
  { id: 'copy', label: 'Copy element', accel: 'Mod+C', area: 'Studio' },
  { id: 'paste', label: 'Paste element', accel: 'Mod+V', area: 'Studio' },
  { id: 'select-all', label: 'Select all elements', accel: 'Mod+A', area: 'Studio' },
  { id: 'preview', label: 'Toggle clean preview', accel: 'Space', area: 'Studio' },
  { id: 'nudge', label: 'Nudge selected elements', accel: 'Arrow keys', area: 'Studio', aliases: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], note: 'Hold Shift for 10 px steps.' },
  { id: 'zoom-in', label: 'Zoom in', accel: 'Mod+=', area: 'Studio', aliases: ['Mod++'] },
  { id: 'zoom-out', label: 'Zoom out', accel: 'Mod+-', area: 'Studio' },
  { id: 'zoom-fit', label: 'Fit to view (reset zoom)', accel: 'Mod+0', area: 'Studio' },
  // Clock Mode
  { id: 'clock-exit', label: 'Exit clock mode', accel: 'Escape', area: 'Clock Mode' },
  { id: 'clock-wake', label: 'Dismiss the screensaver or wake hidden controls', accel: 'Any key', area: 'Clock Mode' },
  // Library
  { id: 'library-search', label: 'Focus the design search box', accel: '/', area: 'Library' },
  // General
  { id: 'palette', label: 'Open the command palette', accel: 'Mod+K', area: 'General' },
  { id: 'shortcuts-sheet', label: 'Open the shortcuts sheet', accel: '?', area: 'General', aliases: ['Shift+/'] },
  { id: 'help', label: 'Open in-app help', accel: 'F1', area: 'General' },
  { id: 'open-clock', label: 'Open fullscreen clock (global)', accel: 'Mod+Alt+F', area: 'General' },
  { id: 'show-app', label: 'Show / hide app (global)', accel: 'Mod+Alt+Space', area: 'General' },
  { id: 'screensaver', label: 'Start screensaver (global)', accel: 'Mod+Alt+L', area: 'General' },
];

/** Plain display form of an accelerator, for example `Mod+K` → `Ctrl + K`. */
export function formatAccel(accel: string): string {
  if (!accel) return '';
  return accel.replace(/Mod/g, 'Ctrl').replace(/\+/g, ' + ');
}

/** Merge saved shortcut overrides (Settings → Shortcuts) into the shared list. */
export function shortcutEntries(custom?: ShortcutMap[] | null): ShortcutEntry[] {
  const overrides = new Map<string, string>();
  for (const s of DEFAULT_SHORTCUTS) overrides.set(s.id, s.accel);
  for (const s of custom ?? []) {
    if (s && s.id && s.accel) overrides.set(s.id, s.accel);
  }
  return SHORTCUT_ENTRIES.map((entry) => ({ ...entry, accel: overrides.get(entry.id) ?? entry.accel }));
}

/** True when the query matches the action name, the key, an alias, a note or the area. */
export function shortcutMatches(entry: ShortcutEntry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const spaced = `${entry.label} ${entry.accel} ${formatAccel(entry.accel)} ${(entry.aliases ?? []).join(' ')} ${entry.note ?? ''} ${entry.area}`.toLowerCase();
  const compact = spaced.replace(/\s+/g, '');
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((token) => spaced.includes(token) || compact.includes(token.replace(/\s+/g, '')));
}

export function filterShortcuts(entries: ShortcutEntry[], query: string): ShortcutEntry[] {
  return entries.filter((entry) => shortcutMatches(entry, query));
}
