import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Button, Icon, IconButton } from './ui';
import type { ShortcutMap } from '../schema/types';
import { createFocusReturn, trapFocusKey, type FocusReturn } from '../services/focusTrap';
import { filterShortcuts, formatAccel, SHORTCUT_AREAS, shortcutEntries } from '../services/shortcuts';

interface Props {
  open: boolean;
  shortcuts?: ShortcutMap[] | null;
  onClose: () => void;
  onOpenHelp?: () => void;
  /** Test hook; the real sheet always starts empty. */
  initialQuery?: string;
}

export function ShortcutsSheet({ open, shortcuts, onClose, onOpenHelp, initialQuery = '' }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<FocusReturn | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    focusRef.current = createFocusReturn(typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);
    setQuery(initialQuery);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      focusRef.current?.restore();
      focusRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const entries = useMemo(() => shortcutEntries(shortcuts), [shortcuts]);
  const filtered = useMemo(() => filterShortcuts(entries, query), [entries, query]);
  const groups = useMemo(
    () =>
      SHORTCUT_AREAS.map((area) => ({ area, entries: filtered.filter((entry) => entry.area === area) })).filter(
        (group) => group.entries.length > 0
      ),
    [filtered]
  );

  if (!open) return null;

  const onPanelKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') trapFocusKey(dialogRef.current, e);
  };

  return (
    <div
      className="palette-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div
        className="shortcuts-panel"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onKeyDown={onPanelKeyDown}
      >
        <div className="sheet-head">
          <div className="sheet-title-wrap">
            <span className="sheet-icon"><Icon name="keyboard" size={18} /></span>
            <div>
              <h2 className="sheet-title">Keyboard shortcuts</h2>
              <p className="sheet-sub">Every shortcut in the app, grouped by area. Search by key or by action name.</p>
            </div>
          </div>
          <IconButton label="Close shortcuts" icon="close" onClick={() => onCloseRef.current()} />
        </div>

        <div className="sheet-search">
          <Icon name="search" size={15} />
          <input
            ref={inputRef}
            className="input"
            type="search"
            value={query}
            placeholder="Search by key (Ctrl+Z) or action (undo)…"
            aria-label="Search shortcuts"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="kbd sheet-esc">Esc</span>
        </div>

        <div className="sheet-body">
          {groups.length === 0 ? (
            <div className="palette-empty" role="status">
              <span className="palette-empty-icon"><Icon name="search" size={22} /></span>
              <div className="palette-empty-title">No shortcuts match “{query.trim()}”</div>
              <div className="palette-empty-sub">Try a key such as Ctrl+S or an action such as save.</div>
            </div>
          ) : (
            groups.map((group) => (
              <section className="shortcut-group" key={group.area} aria-label={`${group.area} shortcuts`}>
                <h3 className="shortcut-group-title">{group.area}</h3>
                <div className="shortcut-group-list">
                  {group.entries.map((entry) => (
                    <div className="shortcut-sheet-row" key={`${entry.area}-${entry.id}`}>
                      <div className="shortcut-sheet-text">
                        <span className="shortcut-sheet-label">{entry.label}</span>
                        {entry.note ? <span className="shortcut-sheet-note">{entry.note}</span> : null}
                      </div>
                      <span className="kbd shortcut-sheet-kbd">{formatAccel(entry.accel)}</span>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>

        <div className="sheet-foot">
          <span className="sheet-foot-note">Global shortcuts work anywhere in Windows from the desktop app. Other shortcuts work in the area named above.</span>
          {onOpenHelp ? (
            <Button size="sm" variant="ghost" icon="help" onClick={onOpenHelp}>
              In-app help
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
