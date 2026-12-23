import type { DesignElement, ElementType } from '../schema/types';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'slider'
  | 'color'
  | 'select'
  | 'segmented'
  | 'toggle'
  | 'timezone'
  | 'duration';

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldDef {
  key: string; // key inside element.config
  label: string;
  type: FieldType;
  section?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: FieldOption[];
  allowNull?: boolean; // color fields: null means inherit
  when?: (cfg: Record<string, unknown>) => boolean;
  hint?: string;
}

export interface ElementDef {
  label: string;
  short: string;
  category: 'Clocks' | 'Time & Date' | 'World' | 'Progress' | 'Utilities' | 'Ambient' | 'Creative' | 'Decor';
  text: boolean; // typography + colour controls apply
  description: string;
  fields: FieldDef[];
}

const opt = (...pairs: string[]): FieldOption[] => {
  const out: FieldOption[] = [];
  for (let i = 0; i < pairs.length; i += 2) out.push({ value: pairs[i], label: pairs[i + 1] });
  return out;
};

const TZ: FieldDef = { key: 'timezone', label: 'Timezone', type: 'timezone', section: 'Time' };

export const ELEMENT_REGISTRY: Record<ElementType, ElementDef> = {
  'digital-clock': {
    label: 'Digital Clock', short: '12:34', category: 'Clocks', text: true,
    description: 'Precise digital time with seconds and milliseconds.',
    fields: [
      { key: 'hourCycle', label: 'Hour cycle', type: 'segmented', options: opt('inherit', 'App', '24h', '24h', '12h', '12h'), section: 'Time', hint: 'App follows Settings → Time. 24h or 12h gives this element its own format.' },
      TZ,
      { key: 'showSeconds', label: 'Seconds', type: 'toggle', section: 'Time' },
      { key: 'showMilliseconds', label: 'Milliseconds', type: 'toggle', section: 'Time', when: (c) => !!c.showSeconds },
      { key: 'leadingZero', label: 'Leading zero', type: 'toggle', section: 'Time' },
      { key: 'separator', label: 'Separator', type: 'text', section: 'Time' },
      { key: 'separatorBlink', label: 'Blink separator', type: 'toggle', section: 'Time' },
      { key: 'digitSpacing', label: 'Digit spacing', type: 'slider', min: -0.08, max: 0.3, step: 0.005, section: 'Typography' },
      { key: 'hourColor', label: 'Hour color', type: 'color', allowNull: true, section: 'Part colors' },
      { key: 'minuteColor', label: 'Minute color', type: 'color', allowNull: true, section: 'Part colors' },
      { key: 'secondColor', label: 'Second color', type: 'color', allowNull: true, section: 'Part colors' },
    ],
  },
  'analog-clock': {
    label: 'Analog Clock', short: '◷', category: 'Clocks', text: false,
    description: 'Dial with configurable hands, ticks and numerals.',
    fields: [
      TZ,
      { key: 'ticks', label: 'Tick marks', type: 'segmented', options: opt('none', 'None', 'hour', 'Hour', 'major', 'Major', 'all', 'All'), section: 'Dial' },
      { key: 'tickCount', label: 'Tick count', type: 'slider', min: 12, max: 60, step: 1, section: 'Dial', when: (c) => c.ticks === 'all' || c.ticks === 'major' },
      { key: 'tickColor', label: 'Tick color', type: 'color', section: 'Dial' },
      { key: 'numerals', label: 'Numerals', type: 'segmented', options: opt('none', 'None', 'arabic', 'Arabic', 'roman', 'Roman'), section: 'Dial' },
      { key: 'numeralColor', label: 'Numeral color', type: 'color', section: 'Dial', when: (c) => c.numerals !== 'none' },
      { key: 'numeralSize', label: 'Numeral size', type: 'slider', min: 10, max: 90, step: 1, unit: 'px', section: 'Dial', when: (c) => c.numerals !== 'none' },
      { key: 'dialColor', label: 'Dial color', type: 'color', section: 'Dial' },
      { key: 'borderWidth', label: 'Outer ring', type: 'slider', min: 0, max: 40, step: 1, unit: 'px', section: 'Dial' },
      { key: 'borderColor', label: 'Ring color', type: 'color', section: 'Dial', when: (c) => Number(c.borderWidth) > 0 },
      { key: 'hourHand', label: 'Hour hand', type: 'segmented', options: opt('classic', 'Classic', 'baton', 'Baton', 'rounded', 'Rounded'), section: 'Hands' },
      { key: 'minuteHand', label: 'Minute hand', type: 'segmented', options: opt('classic', 'Classic', 'baton', 'Baton', 'rounded', 'Rounded'), section: 'Hands' },
      { key: 'secondHand', label: 'Second hand', type: 'segmented', options: opt('needle', 'Needle', 'baton', 'Baton', 'none', 'None'), section: 'Hands' },
      { key: 'hourColor', label: 'Hour color', type: 'color', section: 'Hands' },
      { key: 'minuteColor', label: 'Minute color', type: 'color', section: 'Hands' },
      { key: 'secondColor', label: 'Second color', type: 'color', section: 'Hands', when: (c) => c.secondHand !== 'none' },
      { key: 'pivotColor', label: 'Pivot color', type: 'color', section: 'Hands' },
      { key: 'secondMode', label: 'Seconds', type: 'segmented', options: opt('stepped', 'Stepped', 'smooth', 'Smooth'), section: 'Motion', when: (c) => c.secondHand !== 'none' },
      { key: 'direction', label: 'Rotation', type: 'segmented', options: opt('cw', 'Clockwise', 'ccw', 'Counter'), section: 'Motion' },
      { key: 'shadow', label: 'Hand shadow', type: 'toggle', section: 'Motion' },
      { key: 'periodIndicator', label: 'AM / PM indicator', type: 'segmented', options: opt('auto', 'Auto', 'on', 'On', 'off', 'Off'), section: 'Dial' },
    ],
  },
  'flip-clock': {
    label: 'Flip Clock', short: '12:34', category: 'Clocks', text: true,
    description: 'Split-flap cards with animated digit transitions.',
    fields: [
      { key: 'hourCycle', label: 'Hour cycle', type: 'segmented', options: opt('inherit', 'App', '24h', '24h', '12h', '12h'), section: 'Time', hint: 'App follows Settings → Time. 24h or 12h gives this element its own format.' },
      TZ,
      { key: 'showSeconds', label: 'Seconds', type: 'toggle', section: 'Time' },
      { key: 'showLabels', label: 'Time labels', type: 'toggle', section: 'Time' },
      { key: 'cardColor', label: 'Card color', type: 'color', section: 'Flaps' },
      { key: 'flapColor', label: 'Flap tint', type: 'color', section: 'Flaps' },
      { key: 'digitColor', label: 'Digit color', type: 'color', section: 'Flaps' },
      { key: 'hingeColor', label: 'Hinge color', type: 'color', section: 'Flaps' },
      { key: 'gap', label: 'Card gap', type: 'slider', min: 0, max: 28, step: 1, unit: 'px', section: 'Flaps' },
    ],
  },
  'binary-clock': {
    label: 'Binary Clock', short: '0101', category: 'Clocks', text: true,
    description: 'Binary-coded time in BCD columns or binary rows.',
    fields: [
      TZ,
      { key: 'hourCycle', label: 'Hour cycle', type: 'segmented', options: opt('inherit', 'App', '24h', '24h', '12h', '12h'), section: 'Time', hint: 'App follows Settings → Time. 24h or 12h gives this element its own format.' },
      { key: 'representation', label: 'Representation', type: 'segmented', options: opt('bcd', 'BCD', 'binary-5', 'Binary 5', 'binary-6', 'Binary 6'), section: 'Time' },
      { key: 'showSeconds', label: 'Seconds', type: 'toggle', section: 'Time' },
      { key: 'showLabels', label: 'Column labels', type: 'toggle', section: 'Time' },
      { key: 'dotSize', label: 'Dot size', type: 'slider', min: 8, max: 64, step: 1, unit: 'px', section: 'Look' },
      { key: 'gap', label: 'Dot gap', type: 'slider', min: 0, max: 32, step: 1, unit: 'px', section: 'Look' },
      { key: 'onColor', label: 'Active', type: 'color', section: 'Look' },
      { key: 'offColor', label: 'Inactive', type: 'color', section: 'Look' },
      { key: 'labelColor', label: 'Label color', type: 'color', allowNull: true, section: 'Look', when: (c) => !!c.showLabels },
      { key: 'vertical', label: 'Vertical rows', type: 'toggle', section: 'Look', when: (c) => c.representation !== 'bcd' },
    ],
  },
  'word-clock': {
    label: 'Word Clock', short: 'ten past', category: 'Clocks', text: true,
    description: 'Time written in words, with letter-grid highlighting.',
    fields: [
      { key: 'language', label: 'Language', type: 'select', options: opt('en', 'English', 'de', 'Deutsch', 'es', 'Español', 'fr', 'Français', 'it', 'Italiano', 'pt', 'Português'), section: 'Words' },
      { key: 'display', label: 'Display', type: 'segmented', options: opt('phrase', 'Phrase', 'grid', 'Letter grid'), section: 'Words', when: () => true },
      { key: 'mode', label: 'Hour cycle', type: 'segmented', options: opt('inherit', 'App', '12h', '12h', '24h', '24h'), section: 'Time', hint: 'App follows Settings → Time. 12h or 24h gives this element its own format.' },
      TZ,
      { key: 'highlightColor', label: 'Highlight', type: 'color', section: 'Words' },
      { key: 'inactiveColor', label: 'Inactive', type: 'color', section: 'Words' },
      { key: 'uppercase', label: 'Uppercase', type: 'toggle', section: 'Words', when: (c) => c.display === 'phrase' },
    ],
  },
  date: {
    label: 'Date', short: 'DATE', category: 'Time & Date', text: true,
    description: 'Full date, weekday, month, year, day of year or week number.',
    fields: [
      { key: 'part', label: 'Content', type: 'select', options: opt('full', 'Full date', 'short', 'Short date', 'weekday', 'Weekday', 'month', 'Month', 'year', 'Year', 'day-month', 'Day + month', 'day-of-year', 'Day of year', 'week-number', 'Week number'), section: 'Date' },
      { key: 'format', label: 'Style', type: 'segmented', options: opt('short', 'Short', 'medium', 'Medium', 'long', 'Long'), section: 'Date', when: (c) => c.part === 'full' || c.part === 'short' || c.part === 'weekday' || c.part === 'month' || c.part === 'day-month' },
      { key: 'locale', label: 'Locale', type: 'select', options: opt('en-US', 'English (US)', 'en-GB', 'English (UK)', 'es-ES', 'Español', 'fr-FR', 'Français', 'de-DE', 'Deutsch'), section: 'Date' },
      TZ,
    ],
  },
  'timezone-label': {
    label: 'Timezone Label', short: 'TZ', category: 'World', text: true,
    description: 'Name, zone, abbreviation or offset of a timezone.',
    fields: [
      { ...TZ, section: 'Timezone' },
      { key: 'format', label: 'Text', type: 'segmented', options: opt('city', 'City', 'zone', 'IANA zone', 'abbr', 'Abbrev'), section: 'Timezone' },
      { key: 'showOffset', label: 'Show UTC offset', type: 'toggle', section: 'Timezone' },
    ],
  },
  'city-label': {
    label: 'City Label', short: 'CITY', category: 'World', text: true,
    description: 'A city name bound to a timezone.',
    fields: [
      { key: 'city', label: 'City', type: 'text', section: 'City' },
      { ...TZ, section: 'City' },
    ],
  },
  'utc-offset': {
    label: 'UTC Offset', short: 'UTC+0', category: 'World', text: true,
    description: 'Live UTC offset including daylight saving.',
    fields: [{ ...TZ, section: 'Timezone' }],
  },
  'timezone-clock': {
    label: 'World Clock', short: 'TKYO', category: 'World', text: true,
    description: 'An extra clock for another city with date and offset.',
    fields: [
      { ...TZ, section: 'Time' },
      { key: 'city', label: 'City label', type: 'text', section: 'Time' },
      { key: 'hourCycle', label: 'Hour cycle', type: 'segmented', options: opt('inherit', 'App', '24h', '24h', '12h', '12h'), section: 'Time', hint: 'App follows Settings → Time. 24h or 12h gives this element its own format.' },
      { key: 'showSeconds', label: 'Seconds', type: 'toggle', section: 'Time' },
      { key: 'showDate', label: 'Show date', type: 'toggle', section: 'Time' },
      { key: 'showOffset', label: 'Show offset', type: 'toggle', section: 'Time' },
      { key: 'separator', label: 'Separator', type: 'text', section: 'Time' },
    ],
  },
  progress: {
    label: 'Progress', short: '◐', category: 'Progress', text: true,
    description: 'Circular or linear progress for day, week, month, year or a countdown.',
    fields: [
      { key: 'shape', label: 'Shape', type: 'segmented', options: opt('circular', 'Circular', 'linear', 'Linear'), section: 'Progress' },
      { key: 'metric', label: 'Measures', type: 'select', options: opt('day', 'Day elapsed', 'week', 'Week elapsed', 'month', 'Month elapsed', 'year', 'Year elapsed', 'countdown', 'Countdown to date'), section: 'Progress' },
      { key: 'target', label: 'Target date', type: 'text', section: 'Progress', when: (c) => c.metric === 'countdown', hint: 'ISO date, e.g. 2027-01-01T00:00' },
      { key: 'thickness', label: 'Thickness', type: 'slider', min: 2, max: 40, step: 1, unit: 'px', section: 'Progress' },
      { key: 'trackColor', label: 'Track color', type: 'color', section: 'Progress' },
      { key: 'cap', label: 'Line cap', type: 'segmented', options: opt('round', 'Round', 'butt', 'Flat'), section: 'Progress', when: (c) => c.shape === 'circular' },
      { key: 'showLabel', label: 'Show value', type: 'toggle', section: 'Progress' },
      { key: 'labelColor', label: 'Value color', type: 'color', allowNull: true, section: 'Progress', when: (c) => !!c.showLabel },
      { key: 'labelSize', label: 'Value size', type: 'slider', min: 8, max: 64, step: 1, unit: 'px', section: 'Progress', when: (c) => !!c.showLabel },
    ],
  },
  stopwatch: {
    label: 'Stopwatch', short: '00:00', category: 'Utilities', text: true,
    description: 'Live stopwatch. Control it in Utilities or on the clock display.',
    fields: [
      { key: 'showMilliseconds', label: 'Centiseconds', type: 'toggle', section: 'Stopwatch' },
      { key: 'label', label: 'Label', type: 'text', section: 'Stopwatch' },
      { key: 'labelSize', label: 'Label size', type: 'slider', min: 8, max: 40, step: 1, unit: 'px', section: 'Stopwatch', when: (c) => !!c.label },
    ],
  },
  countdown: {
    label: 'Countdown', short: '05:00', category: 'Utilities', text: true,
    description: 'Countdown timer using monotonic timing.',
    fields: [
      { key: 'duration', label: 'Duration', type: 'duration', section: 'Countdown' },
      { key: 'showHours', label: 'Always show hours', type: 'toggle', section: 'Countdown' },
      { key: 'label', label: 'Label', type: 'text', section: 'Countdown' },
      { key: 'labelSize', label: 'Label size', type: 'slider', min: 8, max: 40, step: 1, unit: 'px', section: 'Countdown', when: (c) => !!c.label },
    ],
  },
  pomodoro: {
    label: 'Pomodoro', short: '25:00', category: 'Utilities', text: true,
    description: 'Focus timer with work, short break and long break phases.',
    fields: [
      { key: 'showLabel', label: 'Show phase label', type: 'toggle', section: 'Pomodoro' },
      { key: 'showSession', label: 'Show session count', type: 'toggle', section: 'Pomodoro' },
    ],
  },
  weather: {
    label: 'Weather', short: '21°', category: 'Utilities', text: true,
    description: 'Optional local weather. Shows a fallback when offline.',
    fields: [
      { key: 'city', label: 'City label', type: 'text', section: 'Weather' },
      { key: 'units', label: 'Units', type: 'segmented', options: opt('metric', '°C', 'imperial', '°F'), section: 'Weather' },
      { key: 'showIcon', label: 'Show icon', type: 'toggle', section: 'Weather' },
      { key: 'showFeels', label: 'Show condition', type: 'toggle', section: 'Weather' },
      { key: 'fallback', label: 'Offline text', type: 'text', section: 'Weather', hint: 'Shown when there is no network or weather is off' },
    ],
  },
  text: {
    label: 'Text', short: 'Aa', category: 'Decor', text: true,
    description: 'Custom text with full typography control.',
    fields: [{ key: 'text', label: 'Text', type: 'textarea', section: 'Text' }],
  },
  divider: {
    label: 'Divider', short: '—', category: 'Decor', text: false,
    description: 'Fine horizontal or vertical rule.',
    fields: [
      { key: 'orientation', label: 'Orientation', type: 'segmented', options: opt('horizontal', 'Horizontal', 'vertical', 'Vertical'), section: 'Divider' },
      { key: 'thickness', label: 'Thickness', type: 'slider', min: 1, max: 24, step: 1, unit: 'px', section: 'Divider' },
      { key: 'style', label: 'Style', type: 'segmented', options: opt('solid', 'Solid', 'dashed', 'Dashed', 'dotted', 'Dotted', 'gradient', 'Fade'), section: 'Divider' },
    ],
  },
  shape: {
    label: 'Shape', short: '●', category: 'Decor', text: false,
    description: 'Decorative circle, ring, rounded box, diamond or line.',
    fields: [
      { key: 'shape', label: 'Shape', type: 'select', options: opt('circle', 'Circle', 'ring', 'Ring', 'square', 'Square', 'diamond', 'Diamond', 'line', 'Horizontal line', 'triangle', 'Triangle', 'glow', 'Soft glow'), section: 'Shape' },
      { key: 'strokeWidth', label: 'Stroke width', type: 'slider', min: 0, max: 40, step: 1, unit: 'px', section: 'Shape', when: (c) => c.shape === 'ring' || c.shape === 'square' || c.shape === 'circle' },
      { key: 'strokeColor', label: 'Stroke color', type: 'color', section: 'Shape', when: (c) => Number(c.strokeWidth) > 0 },
    ],
  },
  svg: {
    label: 'SVG Graphic', short: 'SVG', category: 'Creative', text: false,
    description: 'Inline vector graphic with full resolution. Scripts and external links are removed.',
    fields: [
      { key: 'svg', label: 'SVG markup', type: 'textarea', section: 'SVG', hint: 'Paste SVG markup. Scripts, event handlers and external links are removed on import.' },
      { key: 'tint', label: 'Tint color', type: 'color', section: 'SVG', hint: 'Used where the artwork sets currentColor.' },
      { key: 'label', label: 'Label', type: 'text', section: 'SVG', hint: 'Optional name for screen readers.' },
    ],
  },
  widget: {
    label: 'Ambient Widget', short: 'WID', category: 'Ambient', text: true,
    description: 'Moon phase, sun arc and month calendar for an ambient display.',
    fields: [
      { key: 'widget', label: 'Widget', type: 'select', options: opt('moon-phase', 'Moon phase', 'sun-arc', 'Sun arc', 'calendar-month', 'Month calendar'), section: 'Widget' },
      { key: 'accentColor', label: 'Accent color', type: 'color', section: 'Widget' },
      { key: 'textColor', label: 'Text color', type: 'color', section: 'Widget' },
      { key: 'trackColor', label: 'Track color', type: 'color', section: 'Widget' },
      { key: 'showLabel', label: 'Show label', type: 'toggle', section: 'Widget' },
    ],
  },
  'audio-viz': {
    label: 'Audio Visualizer', short: 'AUD', category: 'Creative', text: false,
    description: 'Reactive bars, wave, ring or pulse driven by a microphone or a built-in demo signal.',
    fields: [
      { key: 'mode', label: 'Mode', type: 'segmented', options: opt('bars', 'Bars', 'wave', 'Wave', 'ring', 'Ring', 'pulse', 'Pulse'), section: 'Visualizer' },
      { key: 'source', label: 'Source', type: 'segmented', options: opt('demo', 'Demo signal', 'mic', 'Microphone'), section: 'Visualizer', hint: 'The microphone needs a click to start and browser permission. The demo signal needs neither.' },
      { key: 'bars', label: 'Bar count', type: 'slider', min: 8, max: 96, step: 1, section: 'Visualizer', when: (c) => c.mode === 'bars' || c.mode === 'ring' },
      { key: 'mirror', label: 'Mirror bars', type: 'toggle', section: 'Visualizer', when: (c) => c.mode === 'bars' },
      { key: 'sensitivity', label: 'Sensitivity', type: 'slider', min: 0.2, max: 3, step: 0.05, unit: '×', section: 'Visualizer' },
      { key: 'color', label: 'Color 1', type: 'color', section: 'Look' },
      { key: 'color2', label: 'Color 2', type: 'color', section: 'Look' },
      { key: 'trackColor', label: 'Track color', type: 'color', section: 'Look' },
    ],
  },
  component: {
    label: 'Component', short: 'CMP', category: 'Creative', text: false,
    description: 'Reusable group of elements. Insert one from the Components list in the Elements tab.',
    fields: [
      { key: 'componentId', label: 'Component ID', type: 'text', section: 'Component', hint: 'Component id; use the Components list to insert a component.' },
    ],
  },
};

export const ELEMENT_CATEGORIES: ElementDef['category'][] = ['Clocks', 'Time & Date', 'World', 'Progress', 'Utilities', 'Ambient', 'Creative', 'Decor'];

export function elementDef(type: ElementType): ElementDef {
  return ELEMENT_REGISTRY[type];
}

export function supportsText(el: DesignElement): boolean {
  return ELEMENT_REGISTRY[el.type]?.text ?? false;
}

export function getPath(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), obj);
}

export function setPath<T>(obj: T, path: string, value: unknown): T {
  const keys = path.split('.');
  const clone = { ...(obj as Record<string, unknown>) };
  let cur: Record<string, unknown> = clone;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    cur[k] = { ...((cur[k] as Record<string, unknown>) ?? {}) };
    cur = cur[k] as Record<string, unknown>;
  }
  cur[keys[keys.length - 1]] = value;
  return clone as T;
}
