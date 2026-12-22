import { describe, expect, it } from 'vitest';
import { DEFAULT_BASE_VARIANT_MS, applyVariant, variantCount, variantDurationMs, variantLabel, variantTransition } from '../src/clock/variants';
import { createDesign, createElement, defaultBackground } from '../src/schema/defaults';
import type { Design } from '../src/schema/types';

function designWithVariants(): Design {
  const base = createDesign('Night');
  base.elements = [createElement('text', { text: 'base' })];
  base.canvas.background = defaultBackground({ type: 'solid', color: '#000000' });
  base.theme = { accent: '#ffb86b' };
  base.transition = { type: 'slide', duration: 700, easing: 'ease-out' };
  base.variants = [
    {
      id: 'var-1',
      name: 'Day',
      elements: [createElement('text', { text: 'day' })],
      background: defaultBackground({ type: 'solid', color: '#ffffff' }),
      accent: '#0066ff',
      durationSec: 20,
      transition: { type: 'blur', duration: 450, easing: 'ease' },
    },
    {
      id: 'var-2',
      name: 'Dawn',
      elements: [createElement('text', { text: 'dawn' })],
      durationSec: 90,
    },
  ];
  return base;
}

describe('design variants', () => {
  it('counts the base design plus variants', () => {
    expect(variantCount(createDesign('Plain'))).toBe(1);
    expect(variantCount(designWithVariants())).toBe(3);
  });

  it('returns the base design for index 0 and out-of-range indexes', () => {
    const d = designWithVariants();
    expect(applyVariant(d, 0)).toBe(d);
    expect(applyVariant(d, -1)).toBe(d);
    expect(applyVariant(d, 9)).toBe(d);
  });

  it('applies variant elements, background and accent', () => {
    const d = designWithVariants();
    const day = applyVariant(d, 1);
    expect(day.elements[0].config.text).toBe('day');
    expect(day.canvas.background.color).toBe('#ffffff');
    expect(day.theme.accent).toBe('#0066ff');
    // The source design is never changed.
    expect(d.elements[0].config.text).toBe('base');
    expect(d.canvas.background.color).toBe('#000000');
    expect(d.theme.accent).toBe('#ffb86b');
    // Variant without background or accent inherits the base ones.
    const dawn = applyVariant(d, 2);
    expect(dawn.elements[0].config.text).toBe('dawn');
    expect(dawn.canvas.background.color).toBe('#000000');
    expect(dawn.theme.accent).toBe('#ffb86b');
  });

  it('labels variants', () => {
    const d = designWithVariants();
    expect(variantLabel(d, 0)).toBe('Base');
    expect(variantLabel(d, 1)).toBe('Day');
    expect(variantLabel(d, 5)).toBe('Variant 5');
  });

  it('gives each variant a duration in milliseconds', () => {
    const d = designWithVariants();
    expect(variantDurationMs(d, 0)).toBe(DEFAULT_BASE_VARIANT_MS);
    expect(variantDurationMs(d, 1)).toBe(20_000);
    expect(variantDurationMs(d, 2)).toBe(90_000);
    expect(variantDurationMs(createDesign('Plain'), 0)).toBe(DEFAULT_BASE_VARIANT_MS);
  });

  it('uses the variant transition first, then the design transition, then the fallback', () => {
    const d = designWithVariants();
    expect(variantTransition(d, 1)).toEqual({ type: 'blur', duration: 450, easing: 'ease' });
    expect(variantTransition(d, 2)).toEqual({ type: 'slide', duration: 700, easing: 'ease-out' });
    const plain = createDesign('Plain');
    expect(variantTransition(plain, 0).type).toBe('crossfade');
    expect(variantTransition(plain, 0).duration).toBeGreaterThan(0);
  });
});
