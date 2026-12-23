/**
 * Built-in preset layout rules (1.9.0).
 *
 * Every built-in element ships with a real rule for wide, square and portrait.
 * Rules reproduce the 1920x1080 composition at 16:9, then pin edges and scale
 * for narrower or wider screens. A few decorative elements are hidden in
 * portrait so the main clock stays clean and never overlaps.
 */
import type { AspectClass, Design, DesignElement, ElementLayoutRule, LayoutPinH, LayoutPinV } from '../schema/types';

type RulePatch = Partial<ElementLayoutRule>;

function builtinRule(el: DesignElement, canvas: { width: number; height: number }): ElementLayoutRule {
  const cw = canvas.width;
  const ch = canvas.height;
  const pinH: LayoutPinH = Math.abs(el.position.x - cw / 2) <= cw * 0.1 ? 'center' : el.position.x < cw / 2 ? 'left' : 'right';
  const yRatio = el.position.y / ch;
  const pinV: LayoutPinV = yRatio < 0.35 ? 'top' : yRatio > 0.67 ? 'bottom' : 'middle';
  return { pinH, pinV, scaleMode: 'shortest', scale: 1, minWidth: null, maxWidth: null, minHeight: null, maxHeight: null, hide: false, safe: true };
}

/** Per-preset fine tuning for portrait phones/monitors, ultrawide and 4:3. */
const OVERRIDES: Record<string, Partial<Record<AspectClass, Record<string, RulePatch>>>> = {
  minimal: {
    portrait: {
      'minimal-tz': { scale: 1.2 },
      'minimal-progress': { scale: 1.2 },
      'minimal-clock': { scale: 1.5 },
      'minimal-rule': { scale: 1.3 },
      'minimal-date': { scale: 1.3 },
      'minimal-signature': { scale: 1.25 },
    },
  },
  midnight: {
    portrait: {
      'midnight-tz': { scale: 1.2 },
      'midnight-clock': { scale: 1.35 },
      'midnight-rule': { scale: 1.25 },
      'midnight-date': { scale: 1.15 },
      'midnight-year': { scale: 1.15 },
      'midnight-utc': { scale: 1.1 },
      'midnight-note': { scale: 1.1 },
    },
  },
  studio: {
    portrait: {
      'studio-mark': { scale: 1.15 },
      'studio-date-top': { scale: 1.1 },
      'studio-clock': { scale: 1.32 },
      'studio-rule': { scale: 1.2 },
      'studio-date': { scale: 1.15 },
      'studio-week': { pinV: 'middle', scale: 1.15 },
      'studio-doy': { pinV: 'middle', scale: 1.15 },
      'studio-tz': { scale: 1.1 },
      'studio-progress': { scale: 1.15 },
    },
  },
  luxury: {
    portrait: {
      'luxury-mark': { scale: 1.25 },
      'luxury-clock': { scale: 1.48 },
      'luxury-rule-center': { scale: 1.5 },
      'luxury-date': { scale: 1.15 },
      'luxury-edition': { pinV: 'middle', scale: 1.2 },
      'luxury-rule-bottom': { scale: 1.1 },
      'luxury-utc': { scale: 1.2 },
      'luxury-tz': { scale: 1.2 },
    },
    wide: {
      'luxury-rule-bottom': { scaleMode: 'width' },
    },
  },
  retro: {
    portrait: {
      'retro-title': { scale: 1.18 },
      'retro-sun': { scale: 1.25 },
      'retro-clock': { scale: 1.22 },
      'retro-horizon': { scale: 1.1 },
      'retro-date': { scale: 1.12 },
      'retro-rule': { scale: 1.1 },
      'retro-tz': { scale: 1.1 },
      'retro-outrun': { scale: 1.1 },
    },
    wide: {
      'retro-horizon': { scaleMode: 'width' },
    },
  },
  terminal: {
    portrait: {
      'terminal-prompt': { scale: 1.1 },
      'terminal-utc': { scale: 1.1 },
      'terminal-clock': { scale: 1.25 },
      'terminal-date': { scale: 1.12 },
      'terminal-rule': { scale: 1.1 },
      'terminal-binary': { scale: 1.15 },
      'terminal-note': { scale: 1.05 },
      'terminal-zone': { scale: 1.08 },
      'terminal-progress': { scale: 1.1 },
      'terminal-node': { scale: 1.05 },
    },
  },
  futuristic: {
    portrait: {
      'future-title': { scale: 1.1 },
      'future-utc': { scale: 1.1 },
      'future-ring-year': { hide: true },
      'future-ring-day': { hide: true },
      'future-clock': { scale: 1.22 },
      'future-date': { scale: 1.12 },
      'future-zone': { scale: 1.1 },
      'future-rule-bottom': { pinV: 'middle', scale: 1.1 },
      'future-tokyo': { scale: 1.1 },
      'future-ny': { scale: 1.1 },
      'future-footer': { scale: 1.1 },
    },
    wide: {
      'future-rule-top': { scaleMode: 'width' },
      'future-rule-bottom': { scaleMode: 'width' },
    },
  },
  'analog-classic': {
    portrait: {
      'analog-brand': { scale: 1.25 },
      'analog-sub': { scale: 1.2 },
      'analog-dial': { scale: 1.85 },
      'analog-date': { pinV: 'middle', scale: 1.8 },
      'analog-tz': { scale: 1.25 },
      'analog-utc': { scale: 1.25 },
    },
  },
  'flip-studio': {
    portrait: {
      'flip-title': { scale: 1.15 },
      'flip-clock': { scale: 1.22 },
      'flip-rule-center': { scale: 1.2 },
      'flip-date': { pinV: 'middle', scale: 1.12 },
      'flip-tz': { scale: 1.1 },
      'flip-progress': { scale: 1.1 },
    },
  },
  ambient: {
    portrait: {
      'ambient-halo': { scale: 1.15 },
      'ambient-tz': { scale: 1.25 },
      'ambient-words': { scale: 1.26, minHeight: 360 },
      'ambient-rule': { scale: 1.2 },
      'ambient-date': { scale: 1.25 },
      'ambient-breathe': { scale: 1.25 },
    },
  },
  oled: {
    portrait: {
      'oled-top': { scale: 1.25 },
      'oled-grid': { scale: 1.35 },
      'oled-date': { pinV: 'middle', scale: 1.55 },
      'oled-progress': { pinV: 'middle', scale: 1.65 },
    },
  },
  'minimalist-white': {
    portrait: {
      'white-kicker': { pinV: 'top', scale: 1.2 },
      'white-weekday': { pinV: 'top', scale: 1.3 },
      'white-date': { pinV: 'top', scale: 1.25 },
      'white-rule': { pinV: 'top', scale: 1.2 },
      'white-progress': { pinV: 'middle', scale: 1.0 },
      'white-week': { pinV: 'middle', scale: 1.0 },
      'white-doy': { pinV: 'middle', scale: 1.0 },
      // Keep the dial: it is the heart of this design. Pin it low and close to the horizontal center.
      'white-dial': { pinV: 'bottom', scale: 1.55 },
      'white-tz': { scale: 1.2 },
      'white-utc': { scale: 1.15 },
      'white-note': { scale: 1.15 },
    },
  },
};

/** Add real wide / square / portrait rules to a built-in preset. */
export function applyBuiltinLayoutRules(design: Design): Design {
  const overrides = design.presetKey ? OVERRIDES[design.presetKey] ?? {} : {};
  const elements = design.elements.map((el) => {
    const base = builtinRule(el, design.canvas);
    const layout: Record<AspectClass, ElementLayoutRule> = {
      wide: { ...base, ...(overrides.wide?.[el.id] ?? {}) },
      square: { ...base, ...(overrides.square?.[el.id] ?? {}) },
      portrait: { ...base, ...(overrides.portrait?.[el.id] ?? {}) },
    };
    return { ...el, layout };
  });
  return { ...design, elements };
}
