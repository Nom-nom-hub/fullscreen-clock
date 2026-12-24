import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Icon, IconButton } from './ui';
import { createFocusReturn, trapFocusKey, type FocusReturn } from '../services/focusTrap';
import { HELP_AREAS, helpAreaUrl } from '../services/help';

/** The list itself, exported so tests can render it without the dialog wrapper. */
export function HelpAreasList() {
  return (
    <div className="help-grid">
      {HELP_AREAS.map((area) => (
        <article className="help-card" key={area.id}>
          <div className="help-card-head">
            <span className="help-card-icon"><Icon name={area.icon} size={17} /></span>
            <h3 className="help-card-title">{area.name}</h3>
          </div>
          <p className="help-card-summary">{area.summary}</p>
          <a className="help-doc-link" href={helpAreaUrl(area)} target="_blank" rel="noopener noreferrer">
            {area.docsLabel} <Icon name="external" size={13} />
          </a>
        </article>
      ))}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export function HelpScreen({ open, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<FocusReturn | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    focusRef.current = createFocusReturn(typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null);
    const timer = window.setTimeout(() => dialogRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      focusRef.current?.restore();
      focusRef.current = null;
    };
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
        className="help-panel"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="In-app help"
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
      >
        <div className="sheet-head">
          <div className="sheet-title-wrap">
            <span className="sheet-icon"><Icon name="help" size={18} /></span>
            <div>
              <h2 className="sheet-title">In-app help</h2>
              <p className="sheet-sub">What each area is for. Each card links to the matching docs page.</p>
            </div>
          </div>
          <IconButton label="Close help" icon="close" onClick={() => onCloseRef.current()} />
        </div>

        <div className="sheet-body help-body">
          <HelpAreasList />
        </div>

        <div className="sheet-foot">
          <span className="sheet-foot-note">Press Ctrl+K for the command palette, or ? for the full shortcuts sheet. Esc closes this screen.</span>
        </div>
      </div>
    </div>
  );
}
