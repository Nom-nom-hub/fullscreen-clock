import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Icon } from './ui';
import { createFocusReturn, moveListIndex, trapFocusKey, type FocusReturn } from '../services/focusTrap';
import { formatAccel } from '../services/shortcuts';
import { orderPaletteWithRecents, searchPalette, type PaletteItem } from '../services/palette';

interface Props {
  open: boolean;
  items: PaletteItem[];
  recentIds: string[];
  onClose: () => void;
  onRun: (item: PaletteItem) => void;
  /** The Reduce motion setting. The OS preference is also handled in CSS. */
  reducedMotion?: boolean;
  /** Test hook; the real palette always starts empty. */
  initialQuery?: string;
}

export function CommandPalette({ open, items, recentIds, onClose, onRun, reducedMotion = false, initialQuery = '' }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<FocusReturn | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isSearching = query.trim().length > 0;
  const view = useMemo(
    () => (isSearching ? { items: searchPalette(items, query), recentCount: 0 } : orderPaletteWithRecents(items, recentIds)),
    [isSearching, items, query, recentIds]
  );
  const results = view.items;
  const safeActive = results.length > 0 ? Math.min(active, results.length - 1) : 0;

  // On open: remember focus, reset the box, and focus the search input.
  // On close or unmount: put focus back where it came from.
  useEffect(() => {
    if (!open) return;
    focusRef.current = createFocusReturn(typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);
    setQuery(initialQuery);
    setActive(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      focusRef.current?.restore();
      focusRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Escape closes even if focus is outside the result list.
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

  // Reset the highlight when the query changes and keep the active row in view.
  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const row = listRef.current?.querySelector<HTMLElement>(`[data-palette-index="${safeActive}"]`);
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [open, safeActive, results.length]);

  if (!open) return null;

  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    onRun(item);
    onCloseRef.current();
  };

  const onPanelKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((cur) => moveListIndex(cur, results.length, 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((cur) => moveListIndex(cur, results.length, -1));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[safeActive]);
      return;
    }
    if (e.key === 'Tab') {
      trapFocusKey(dialogRef.current, e);
    }
  };

  return (
    <div
      className={`palette-backdrop ${reducedMotion ? 'no-motion' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div
        className="palette-panel"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={onPanelKeyDown}
      >
        <div className="palette-search">
          <Icon name="search" size={17} />
          <input
            ref={inputRef}
            className="palette-input"
            type="text"
            value={query}
            placeholder="Search designs, pages and actions…"
            aria-label="Search designs, pages and actions"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="palette-results"
            aria-activedescendant={results.length > 0 ? `palette-row-${safeActive}` : undefined}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className="kbd palette-esc">Esc</span>
        </div>

        <div className="palette-results" id="palette-results" role="listbox" aria-label="Palette results" ref={listRef}>
          {results.length === 0 ? (
            <div className="palette-empty" role="status">
              <span className="palette-empty-icon"><Icon name="search" size={22} /></span>
              <div className="palette-empty-title">No matches for “{query.trim()}”</div>
              <div className="palette-empty-sub">Try a design name, a page, or an action. Press Esc to close.</div>
            </div>
          ) : (
            results.map((item, i) => (
              <Fragment key={item.id}>
                {!isSearching && i === 0 ? (
                  <div className="palette-group">{view.recentCount > 0 ? 'Recent' : 'All designs, pages and actions'}</div>
                ) : null}
                {!isSearching && view.recentCount > 0 && i === view.recentCount ? (
                  <div className="palette-group">Everything else</div>
                ) : null}
                <button
                  type="button"
                  id={`palette-row-${i}`}
                  role="option"
                  aria-selected={i === safeActive}
                  data-palette-index={i}
                  className={`palette-item ${i === safeActive ? 'is-active' : ''}`}
                  onMouseMove={() => {
                    if (i !== safeActive) setActive(i);
                  }}
                  onClick={() => choose(item)}
                >
                  <span className="palette-item-icon"><Icon name={item.icon} size={16} /></span>
                  <span className="palette-item-text">
                    <span className="palette-item-title">{item.title}</span>
                    <span className="palette-item-sub">{item.subtitle}</span>
                  </span>
                  <span className={`palette-kind palette-kind-${item.kind}`}>{item.kind}</span>
                  {item.shortcut ? <span className="kbd palette-kbd">{formatAccel(item.shortcut)}</span> : null}
                </button>
              </Fragment>
            ))
          )}
        </div>

        <div className="palette-foot" aria-hidden="true">
          <span><span className="kbd palette-mini">↑</span><span className="kbd palette-mini">↓</span> Move</span>
          <span><span className="kbd palette-mini">Enter</span> Run</span>
          <span><span className="kbd palette-mini">Esc</span> Close</span>
          <span className="palette-foot-tip">Tab stays inside the palette</span>
        </div>
      </div>
    </div>
  );
}
