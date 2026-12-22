import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from '../src/schema/defaults';
import type { DesignElement } from '../src/schema/types';
import { elementsAtPoint, nextStackElement, pointInElement } from '../src/editor/stackPick';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function baseEl(): DesignElement {
  return createElement('digital-clock');
}

function box(id: string, z: number, extra: Partial<DesignElement> = {}): DesignElement {
  const el = baseEl();
  return {
    ...el,
    id,
    name: id,
    z,
    position: { x: 960, y: 540 },
    size: { width: 400, height: 200 },
    rotation: 0,
    visible: true,
    locked: false,
    ...extra,
  };
}

describe('stacked element picking (Alt+click / repeat-click cycling)', () => {
  it('lists every visible element under the point, topmost first', () => {
    const els = [box('back', 1), box('front', 9), box('middle', 4), box('hidden', 20, { visible: false }), box('far', 12, { position: { x: 100, y: 100 } })];
    const hits = elementsAtPoint(els, 960, 540);
    expect(hits.map((h) => h.id)).toEqual(['front', 'middle', 'back']);
  });

  it('does not list an element that does not cover the point', () => {
    const els = [box('a', 1)];
    expect(elementsAtPoint(els, 10, 10)).toEqual([]);
  });

  it('respects element rotation in hit testing', () => {
    const el = box('rot', 1, { size: { width: 200, height: 20 }, rotation: 90 });
    // Rotated 90 degrees the box is tall and narrow: (0, +80) is inside, (+80, 0) is outside.
    expect(pointInElement(el, 960, 620)).toBe(true);
    expect(pointInElement(el, 1040, 540)).toBe(false);
    expect(pointInElement(el, 960 + 120, 540)).toBe(false);
  });

  it('plain click on a single element still picks that element', () => {
    const only = box('solo', 3);
    const hits = elementsAtPoint([only], 960, 540);
    expect(hits).toHaveLength(1);
    // With no current element, or when the element is already selected, the cycle stays on it.
    expect(nextStackElement(hits, null)?.id).toBe('solo');
    expect(nextStackElement(hits, 'solo')?.id).toBe('solo');
  });

  it('cycles down the stack and wraps back to the top', () => {
    const hits = elementsAtPoint([box('back', 1), box('front', 9), box('middle', 4)], 960, 540);
    expect(hits.map((h) => h.id)).toEqual(['front', 'middle', 'back']);
    expect(nextStackElement(hits, null)?.id).toBe('front');
    expect(nextStackElement(hits, 'front')?.id).toBe('middle');
    expect(nextStackElement(hits, 'middle')?.id).toBe('back');
    expect(nextStackElement(hits, 'back')?.id).toBe('front');
  });

  it('starts at the topmost element when the selection is not under the pointer', () => {
    const hits = elementsAtPoint([box('back', 1), box('front', 9)], 960, 540);
    expect(nextStackElement(hits, 'somewhere-else')?.id).toBe('front');
  });

  it('the Studio canvas uses the shared stack picker for Alt+click and repeat click', () => {
    const src = readFileSync(join(root, 'src/editor/Canvas.tsx'), 'utf8');
    expect(src).toContain("from './stackPick'");
    expect(src).toContain('elementsAtPoint(');
    expect(src).toContain('nextStackElement(');
    expect(src).toContain('e.altKey');
    expect(src).toContain('lastClick.current');
  });
});
