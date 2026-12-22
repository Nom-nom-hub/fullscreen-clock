import { describe, expect, it } from 'vitest';
import { accessibilityDataAttributes } from '../src/services/accessibility';
import { defaultSettings } from '../src/schema/defaults';

describe('accessibility settings → root attributes', () => {
  it('returns no attributes when everything is off (keyboard hints on by default)', () => {
    const s = defaultSettings();
    expect(accessibilityDataAttributes(s)).toEqual({ 'data-keyboard-hints': 'true' });
    expect(
      accessibilityDataAttributes({ accessibility: { highContrast: false, largeText: false, underlineLinks: false, keyboardHints: false } })
    ).toEqual({});
  });

  it('maps each toggle to its attribute', () => {
    const attrs = accessibilityDataAttributes({
      accessibility: { highContrast: true, largeText: true, underlineLinks: true, keyboardHints: true },
    });
    expect(attrs).toEqual({
      'data-contrast': 'high',
      'data-text-size': 'large',
      'data-underline-links': 'true',
      'data-keyboard-hints': 'true',
    });
  });

  it('is defensive about missing settings', () => {
    expect(accessibilityDataAttributes(undefined)).toEqual({});
    expect(accessibilityDataAttributes({})).toEqual({});
  });
});
