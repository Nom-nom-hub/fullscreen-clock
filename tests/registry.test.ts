import { describe, expect, it } from 'vitest';
import { ELEMENT_CATEGORIES, ELEMENT_REGISTRY } from '../src/elements/registry';
import { createDesign, createElement } from '../src/schema/defaults';
import { validateDesign } from '../src/schema/validate';
import type { ElementType } from '../src/schema/types';

const TYPES = Object.keys(ELEMENT_REGISTRY) as ElementType[];

describe('element registry (creative expansion)', () => {
  it('has a label, short glyph, description and fields array for every element type', () => {
    for (const type of TYPES) {
      const def = ELEMENT_REGISTRY[type];
      expect(def, type).toBeTruthy();
      expect(def.label.length, type).toBeGreaterThan(0);
      expect(def.short.length, type).toBeGreaterThan(0);
      expect(def.description.length, type).toBeGreaterThan(0);
      expect(Array.isArray(def.fields), type).toBe(true);
    }
  });

  it('includes the four new creative element types', () => {
    for (const t of ['svg', 'widget', 'audio-viz', 'component'] as ElementType[]) {
      expect(TYPES).toContain(t);
    }
    expect(ELEMENT_REGISTRY.svg.category).toBe('Creative');
    expect(ELEMENT_REGISTRY['audio-viz'].category).toBe('Creative');
    expect(ELEMENT_REGISTRY.component.category).toBe('Creative');
    expect(ELEMENT_REGISTRY.widget.category).toBe('Ambient');
  });

  it('places every registry entry into exactly one listed category', () => {
    for (const type of TYPES) {
      expect(ELEMENT_CATEGORIES).toContain(ELEMENT_REGISTRY[type].category);
    }
    for (const cat of ELEMENT_CATEGORIES) {
      expect(TYPES.some((t) => ELEMENT_REGISTRY[t].category === cat), cat).toBe(true);
    }
    expect(ELEMENT_CATEGORIES).toEqual(['Clocks', 'Time & Date', 'World', 'Progress', 'Utilities', 'Ambient', 'Creative', 'Decor']);
  });

  it('creates default elements with usable config for the new types', () => {
    const svg = createElement('svg');
    expect(String(svg.config.svg)).toContain('<svg');
    const widget = createElement('widget');
    expect(['moon-phase', 'sun-arc', 'calendar-month']).toContain(widget.config.widget);
    const viz = createElement('audio-viz');
    expect(viz.config.mode).toBe('bars');
    expect(viz.config.source).toBe('demo');
    const comp = createElement('component');
    expect(comp.config).toHaveProperty('componentId');
    expect(comp.size.width).toBeGreaterThan(0);
  });

  it('round-trips a design with svg, widget, audio-viz and component elements through validation', () => {
    const design = createDesign('Creative mix');
    design.elements = [
      createElement('svg', { svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/></svg>', tint: '#ffb86b' }),
      createElement('widget', { widget: 'calendar-month' }),
      createElement('audio-viz', { mode: 'ring', source: 'mic', bars: 24 }),
      createElement('component', { componentId: 'cmp-header', label: 'Header' }),
    ];
    const res = validateDesign(JSON.parse(JSON.stringify(design)));
    expect(res.errors).toEqual([]);
    expect(res.design!.elements.map((e) => e.type)).toEqual(['svg', 'widget', 'audio-viz', 'component']);
  });

  it('strips scripts and event handlers from svg elements during validation', () => {
    const design = createDesign('Unsafe svg');
    design.elements = [
      createElement('svg', {
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><circle cx="5" cy="5" r="4" fill="red"/></a></svg>',
      }),
    ];
    const res = validateDesign(JSON.parse(JSON.stringify(design)));
    expect(res.errors).toEqual([]);
    const svg = String(res.design!.elements[0].config.svg);
    expect(svg).toContain('<circle');
    expect(svg.toLowerCase()).not.toContain('script');
    expect(svg.toLowerCase()).not.toContain('javascript:');
    expect(svg.toLowerCase()).not.toContain('onload');
  });

  it('normalizes unknown widget and audio-viz options to safe defaults', () => {
    const design = createDesign('Bad options');
    design.elements = [
      createElement('widget', { widget: 'evil' }),
      createElement('audio-viz', { mode: 'hack', source: 'camera', bars: 9999, sensitivity: 99 }),
    ];
    const res = validateDesign(JSON.parse(JSON.stringify(design)));
    expect(res.design!.elements[0].config.widget).toBe('moon-phase');
    expect(res.design!.elements[1].config.mode).toBe('bars');
    expect(res.design!.elements[1].config.source).toBe('demo');
    expect(res.design!.elements[1].config.bars).toBe(96);
    expect(res.design!.elements[1].config.sensitivity).toBe(3);
  });
});
