/**
 * Accessibility preferences → root data attributes + CSS.
 * Pure attribute mapping so it can be unit-tested without a DOM.
 */
import type { Settings } from '../schema/types';

export type AccessibilitySettings = Pick<Settings, 'accessibility'>;

/** Root attributes derived from the accessibility settings. Absent key = attribute removed. */
export function accessibilityDataAttributes(settings: Partial<AccessibilitySettings> | undefined | null): Record<string, string> {
  const a = settings?.accessibility;
  if (!a) return {};
  const attrs: Record<string, string> = {};
  if (a.highContrast) attrs['data-contrast'] = 'high';
  if (a.largeText) attrs['data-text-size'] = 'large';
  if (a.underlineLinks) attrs['data-underline-links'] = 'true';
  if (a.keyboardHints) attrs['data-keyboard-hints'] = 'true';
  return attrs;
}

const MANAGED_ATTRS = ['data-contrast', 'data-text-size', 'data-underline-links', 'data-keyboard-hints'];

/** Apply the attributes to <html>, removing the ones that are off. Safe without a DOM. */
export function applyAccessibility(settings: Partial<AccessibilitySettings> | undefined | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!root) return;
  const attrs = accessibilityDataAttributes(settings);
  for (const key of MANAGED_ATTRS) {
    if (attrs[key] === undefined) root.removeAttribute(key);
    else root.setAttribute(key, attrs[key]);
  }
}
