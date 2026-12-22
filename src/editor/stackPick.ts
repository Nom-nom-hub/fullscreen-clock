import type { DesignElement } from '../schema/types';

/** True when the logical point (px, py) lies inside the element's (possibly rotated) box. */
export function pointInElement(el: DesignElement, px: number, py: number): boolean {
  const dx = px - el.position.x;
  const dy = py - el.position.y;
  const r = (-(el.rotation || 0) * Math.PI) / 180;
  const rx = dx * Math.cos(r) - dy * Math.sin(r);
  const ry = dx * Math.sin(r) + dy * Math.cos(r);
  return Math.abs(rx) <= el.size.width / 2 && Math.abs(ry) <= el.size.height / 2;
}

/**
 * All visible elements under a point, topmost first. The order is the stacking order used by
 * Alt+click and repeat-click cycling on the Studio canvas.
 */
export function elementsAtPoint(elements: DesignElement[], px: number, py: number): DesignElement[] {
  return elements
    .filter((el) => el.visible && pointInElement(el, px, py))
    .map((el, index) => ({ el, index }))
    .sort((a, b) => (b.el.z - a.el.z) || (a.index - b.index))
    .map((x) => x.el);
}

/**
 * Next element for a stack cycle. With no current element (or one that is not under the
 * point) the topmost element is returned. Otherwise the next element below is returned and
 * the cycle wraps from the bottom back to the top.
 */
export function nextStackElement(hits: DesignElement[], currentId: string | null): DesignElement | null {
  if (hits.length === 0) return null;
  if (currentId === null) return hits[0];
  const i = hits.findIndex((h) => h.id === currentId);
  if (i < 0) return hits[0];
  return hits[(i + 1) % hits.length];
}
