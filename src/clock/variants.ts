import type { Design, Transition } from '../schema/types';

/** Variant 0 is the base design; 1..n are design.variants[index - 1]. */
export const DEFAULT_BASE_VARIANT_MS = 60_000;
export const FALLBACK_TRANSITION: Transition = { type: 'crossfade', duration: 600, easing: 'ease-in-out' };

export function variantCount(design: Design): number {
  return 1 + (Array.isArray(design.variants) ? design.variants.length : 0);
}

/** Return the design as it looks for the given variant index. Out-of-range or 0 returns the base design. */
export function applyVariant(design: Design, index: number): Design {
  if (!index || index < 1) return design;
  const variant = design.variants?.[index - 1];
  if (!variant) return design;
  return {
    ...design,
    elements: variant.elements,
    canvas: { ...design.canvas, background: variant.background ?? design.canvas.background },
    theme: variant.accent ? { accent: variant.accent } : design.theme,
  };
}

export function variantLabel(design: Design, index: number): string {
  if (index <= 0) return 'Base';
  return design.variants?.[index - 1]?.name ?? `Variant ${index}`;
}

/** How long variant `index` stays on screen when variants rotate. */
export function variantDurationMs(design: Design, index: number): number {
  if (index <= 0) {
    const baseSec = design.baseDurationSec;
    return Number.isFinite(baseSec) && (baseSec as number) > 0 ? Math.max(3000, Math.round((baseSec as number) * 1000)) : DEFAULT_BASE_VARIANT_MS;
  }
  const v = design.variants?.[index - 1];
  const sec = v && Number.isFinite(v.durationSec) ? v.durationSec : 60;
  return Math.max(3000, Math.round(sec * 1000));
}

/** Transition used when switching to variant `index`: variant's own, then the design default. */
export function variantTransition(design: Design, index: number): Transition {
  const v = index > 0 ? design.variants?.[index - 1] : undefined;
  return v?.transition ?? design.transition ?? FALLBACK_TRANSITION;
}
