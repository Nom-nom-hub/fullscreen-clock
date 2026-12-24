/** Keyboard and focus helpers shared by the palette, shortcuts sheet and help screen. */

export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface FocusableLike {
  focus: () => void;
}

export interface FocusReturn {
  /** Put focus back on the element that was active when the dialog opened. Runs once. */
  restore: () => boolean;
}

/** Remember the active element so a closing dialog can return focus exactly where it came from. */
export function createFocusReturn(active: FocusableLike | null | undefined): FocusReturn {
  let restored = false;
  return {
    restore() {
      if (restored || !active || typeof active.focus !== 'function') return false;
      restored = true;
      try {
        active.focus();
      } catch {
        return false;
      }
      return true;
    },
  };
}

/** True when the event target takes typed text, so single-key shortcuts must stay quiet. */
export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return el.isContentEditable === true;
}

export interface FocusContainerLike {
  querySelectorAll: (selector: string) => ArrayLike<FocusableLike>;
}

export interface TabKeyLike {
  key: string;
  shiftKey?: boolean;
  preventDefault?: () => void;
}

/**
 * Keep Tab and Shift+Tab inside a dialog. Returns true when the event was handled.
 * The active element is passed in so the wrap logic is testable without a DOM.
 */
export function trapFocusKey(container: FocusContainerLike | null | undefined, event: TabKeyLike, active?: FocusableLike | null): boolean {
  if (!container || event.key !== 'Tab') return false;
  const nodes = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR));
  if (nodes.length === 0) return false;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const current = active ?? (typeof document !== 'undefined' ? (document.activeElement as unknown as FocusableLike | null) : null);
  if (event.shiftKey) {
    if (!current || current === first || !nodes.includes(current)) {
      event.preventDefault?.();
      last.focus();
      return true;
    }
    return false;
  }
  if (current === last) {
    event.preventDefault?.();
    first.focus();
    return true;
  }
  return false;
}

/** Arrow-key movement for a list. Wraps at both ends. */
export function moveListIndex(current: number, length: number, delta: number): number {
  if (length <= 0) return 0;
  const safe = Math.min(Math.max(current, 0), length - 1);
  return (safe + delta + length) % length;
}
