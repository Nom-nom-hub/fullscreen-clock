import type { Design, DesignElement } from '../schema/types';

/** Element types that can store an explicit hour-cycle choice. */
export const HOUR_CYCLE_ELEMENT_TYPES = new Set(['digital-clock', 'flip-clock', 'timezone-clock', 'binary-clock']);

export type OwnHourCycle = '12h' | '24h';

/** Config key that stores the hour-cycle choice for this element (word clock keeps its historical `mode` key). */
export function hourCycleConfigKey(el: Pick<DesignElement, 'type'>): 'hourCycle' | 'mode' | null {
  if (HOUR_CYCLE_ELEMENT_TYPES.has(el.type)) return 'hourCycle';
  if (el.type === 'word-clock') return 'mode';
  return null;
}

/** The element's own explicit hour cycle, or null when it follows the app setting. */
export function ownHourCycle(el: Pick<DesignElement, 'type' | 'config'>): OwnHourCycle | null {
  const key = hourCycleConfigKey(el);
  if (!key) return null;
  const value = (el.config as Record<string, unknown>)[key];
  return value === '12h' || value === '24h' ? value : null;
}

/** Return a copy of one element that follows the app hour cycle. */
export function inheritHourCycle(el: DesignElement): DesignElement {
  const key = hourCycleConfigKey(el);
  if (!key) return el;
  const cfg = el.config as Record<string, unknown>;
  if (ownHourCycle(el) === null && cfg[key] === 'inherit') return el;
  return { ...el, config: { ...cfg, [key]: 'inherit' } };
}

/** Copy of a design (base and saved variants) whose clock elements all follow the app hour cycle. */
export function inheritDesignHourCycles(design: Design): Design {
  let changed = false;
  const mapElements = (elements: DesignElement[]): DesignElement[] => {
    let local = false;
    const next = elements.map((el) => {
      const out = inheritHourCycle(el);
      if (out !== el) local = true;
      return out;
    });
    if (!local) return elements;
    changed = true;
    return next;
  };
  const elements = mapElements(design.elements);
  const variants = design.variants?.map((variant) => {
    if (!Array.isArray(variant.elements)) return variant;
    const next = mapElements(variant.elements);
    return next === variant.elements ? variant : { ...variant, elements: next };
  });
  if (!changed) return design;
  return { ...design, elements, ...(variants ? { variants } : {}) };
}

/** Summary of explicit hour-cycle choices in a design, including saved variants. */
export function designOwnHourCycles(design: Pick<Design, 'elements' | 'variants'>): {
  count: number;
  formats: OwnHourCycle[];
  elements: DesignElement[];
} {
  const all: DesignElement[] = [...design.elements];
  for (const variant of design.variants ?? []) {
    if (Array.isArray(variant.elements)) all.push(...variant.elements);
  }
  const fixed = all.filter((el) => ownHourCycle(el) !== null);
  const formats = Array.from(new Set(fixed.map((el) => ownHourCycle(el) as OwnHourCycle)));
  return { count: fixed.length, formats, elements: fixed };
}

export function hourCycleLabel(cycle: OwnHourCycle): string {
  return cycle === '12h' ? '12-hour' : '24-hour';
}
