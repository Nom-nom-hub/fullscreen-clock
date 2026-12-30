import type {
  Alarm,
  AlwaysOnCareSettings,
  Background,
  Design,
  DesignElement,
  ElementAnimation,
  ElementStyle,
  ElementType,
  Gradient,
  NightDimmingSchedule,
  PixelShiftSettings,
  ScreenOffSchedule,
  Settings,
  ShortcutMap,
} from './types';
import { SCHEMA_VERSION } from './types';

export const DEFAULT_SHADOW = { enabled: false, x: 0, y: 8, blur: 24, spread: 0, color: 'rgba(0,0,0,0.45)' };

export function defaultStyle(overrides: Partial<ElementStyle> = {}): ElementStyle {
  return {
    fontFamily: 'sans',
    fontSize: 48,
    fontWeight: 500,
    fontStyle: 'normal',
    letterSpacing: 0,
    lineHeight: 1,
    textAlign: 'center',
    textTransform: 'none',
    color: '#ffffff',
    colorGradient: null,
    background: { enabled: false, color: 'rgba(255,255,255,0.08)', gradient: null, borderRadius: 16, paddingX: 24, paddingY: 16 },
    border: { enabled: false, width: 1, color: 'rgba(255,255,255,0.2)', radius: 16 },
    shadow: { ...DEFAULT_SHADOW },
    glow: { enabled: false, blur: 24, color: '#ffb86b', intensity: 1 },
    outline: { enabled: false, width: 1, color: '#000000' },
    blur: 0,
    fill: '#ffffff',
    fillGradient: null,
    shapeRadius: 0,
    effects: { preset: 'none', intensity: 0.6 },
    ...overrides,
  };
}

export function defaultAnimation(overrides: Partial<ElementAnimation> = {}): ElementAnimation {
  return {
    type: 'none',
    duration: 900,
    delay: 0,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    loop: false,
    direction: 'up',
    intensity: 24,
    ...overrides,
  };
}

export function defaultGradient(overrides: Partial<Gradient> = {}): Gradient {
  return {
    type: 'linear',
    angle: 135,
    stops: [
      { color: '#ffb86b', position: 0 },
      { color: '#ff6b4a', position: 1 },
    ],
    ...overrides,
  };
}

export function defaultBackground(overrides: Partial<Background> = {}): Background {
  return {
    type: 'solid',
    color: '#0b0c0f',
    gradient: defaultGradient({ stops: [{ color: '#141824', position: 0 }, { color: '#05060a', position: 1 }] }),
    image: { src: '', fit: 'cover', position: '50% 50%', blur: 0, brightness: 1, contrast: 1, saturation: 1, opacity: 1 },
    video: { source: 'url', src: '', stillWhenReducedMotion: true, fit: 'cover', loop: true, muted: true, speed: 1, start: 0, opacity: 1 },
    animated: { kind: 'aurora', speed: 1, color1: '#2a1a6b', color2: '#0e5e6f', color3: '#b83280' },
    shader: { preset: 'aurora', speed: 1, intensity: 1, color1: '#2a1a6b', color2: '#0e5e6f', color3: '#b83280' },
    overlay: { enabled: false, color: '#000000', opacity: 0.3 },
    noise: 0,
    vignette: 0,
    scanlines: 0,
    ...overrides,
  };
}

export const ELEMENT_TYPE_LABELS: Record<ElementType, string> = {
  'digital-clock': 'Digital Clock',
  'analog-clock': 'Analog Clock',
  'flip-clock': 'Flip Clock',
  'binary-clock': 'Binary Clock',
  'word-clock': 'Word Clock',
  date: 'Date',
  'timezone-label': 'Timezone Label',
  'city-label': 'City Label',
  'utc-offset': 'UTC Offset',
  'timezone-clock': 'World Clock',
  progress: 'Progress',
  stopwatch: 'Stopwatch',
  countdown: 'Countdown',
  pomodoro: 'Pomodoro',
  weather: 'Weather',
  text: 'Text',
  divider: 'Divider',
  shape: 'Shape',
  svg: 'SVG Graphic',
  widget: 'Ambient Widget',
  'audio-viz': 'Audio Visualizer',
  component: 'Component',
};

let counter = 0;
export function newId(prefix = 'el'): string {
  counter = (counter + 1) % 46656;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${rand}`;
}

export function createElement(type: ElementType, config: Record<string, unknown> = {}, style: Partial<ElementStyle> = {}, partial: Partial<DesignElement> = {}): DesignElement {
  const base: Record<ElementType, { w: number; h: number; cfg: Record<string, unknown>; st: Partial<ElementStyle> }> = {
    'digital-clock': {
      w: 760, h: 190,
      cfg: { hourCycle: 'inherit', showSeconds: true, showMilliseconds: false, leadingZero: true, hoursStyle: true, minutesStyle: true, secondsStyle: true, separator: ':', separatorBlink: false, separatorColor: null, ampm: true, digitSpacing: 0, timezone: 'local' },
      st: { fontSize: 180, fontWeight: 600, letterSpacing: -0.02 },
    },
    'analog-clock': {
      w: 520, h: 520,
      cfg: { timezone: 'local', dialColor: '#ffffff', dialGradient: null, borderColor: '#111111', borderWidth: 0, ticks: 'minor', tickColor: '#111111', numerals: 'arabic', numeralColor: '#111111', numeralSize: 34, hourHand: 'classic', minuteHand: 'classic', secondHand: 'needle', hourColor: '#111111', minuteColor: '#111111', secondColor: '#e5484d', pivotColor: '#111111', secondMode: 'stepped', direction: 'cw', shadow: true, tickCount: 60, periodIndicator: 'auto' },
      st: { color: '#111111' },
    },
    'flip-clock': {
      w: 760, h: 220,
      cfg: { hourCycle: 'inherit', showSeconds: true, showLabels: false, cardColor: '#1c1d22', digitColor: '#f5f1e8', flapColor: '#26272e', gap: 8, hingeColor: 'rgba(0,0,0,0.5)', timezone: 'local' },
      st: { fontSize: 150, fontWeight: 700 },
    },
    'binary-clock': {
      w: 320, h: 280,
      cfg: { timezone: 'local', hourCycle: 'inherit', showSeconds: false, representation: 'bcd', onColor: '#7df9c7', offColor: 'rgba(255,255,255,0.08)', dotSize: 26, gap: 10, showLabels: true, labelColor: null, vertical: false },
      st: { fontSize: 14, fontWeight: 600 },
    },
    'word-clock': {
      w: 900, h: 300,
      cfg: { language: 'en', display: 'phrase', timezone: 'local', highlightColor: '#ffb86b', inactiveColor: 'rgba(255,255,255,0.16)', mode: 'inherit', uppercase: true },
      st: { fontSize: 64, fontWeight: 500, letterSpacing: 0.02 },
    },
    date: {
      w: 420, h: 50,
      cfg: { part: 'full', locale: 'en-US', format: 'long', timezone: 'local', customFormat: '' },
      st: { fontSize: 28, fontWeight: 500, letterSpacing: 0.12, textTransform: 'uppercase' },
    },
    'timezone-label': {
      w: 260, h: 36,
      cfg: { timezone: 'Europe/London', format: 'city', showOffset: false },
      st: { fontSize: 18, fontWeight: 600, letterSpacing: 0.22, textTransform: 'uppercase', color: 'rgba(255,255,255,0.6)' },
    },
    'city-label': {
      w: 260, h: 40,
      cfg: { city: 'London', timezone: 'Europe/London' },
      st: { fontSize: 22, fontWeight: 600, letterSpacing: 0.1 },
    },
    'utc-offset': {
      w: 160, h: 32,
      cfg: { timezone: 'local' },
      st: { fontSize: 16, fontWeight: 600, letterSpacing: 0.08, color: 'rgba(255,255,255,0.55)' },
    },
    'timezone-clock': {
      w: 320, h: 140,
      cfg: { timezone: 'Asia/Tokyo', city: 'Tokyo', hourCycle: 'inherit', showSeconds: false, showDate: true, showOffset: true, separator: ':' },
      st: { fontSize: 64, fontWeight: 600 },
    },
    progress: {
      w: 220, h: 220,
      cfg: { shape: 'circular', metric: 'day', thickness: 10, trackColor: 'rgba(255,255,255,0.1)', cap: 'round', showLabel: true, labelColor: null, labelSize: 16 },
      st: { color: '#ffb86b' },
    },
    stopwatch: {
      w: 420, h: 110,
      cfg: { showMilliseconds: true, label: '', labelSize: 14 },
      st: { fontSize: 80, fontWeight: 600 },
    },
    countdown: {
      w: 420, h: 130,
      cfg: { duration: 300, showHours: false, showMilliseconds: false, label: 'COUNTDOWN', labelSize: 14, style: 'digits' },
      st: { fontSize: 84, fontWeight: 600 },
    },
    pomodoro: {
      w: 420, h: 150,
      cfg: { work: 25, shortBreak: 5, longBreak: 15, intervals: 4, showLabel: true, showSession: true },
      st: { fontSize: 72, fontWeight: 600 },
    },
    weather: {
      w: 260, h: 120,
      cfg: { city: 'Local', units: 'auto', showFeels: false, showIcon: true, fallback: '--°  Offline' },
      st: { fontSize: 40, fontWeight: 600 },
    },
    text: {
      w: 480, h: 60,
      cfg: { text: 'Your text here', textAlign: 'center' },
      st: { fontSize: 36, fontWeight: 500 },
    },
    divider: {
      w: 240, h: 4,
      cfg: { orientation: 'horizontal', thickness: 2, style: 'solid' },
      st: { color: 'rgba(255,255,255,0.3)', fill: 'rgba(255,255,255,0.3)' },
    },
    shape: {
      w: 160, h: 160,
      cfg: { shape: 'circle', strokeWidth: 0, strokeColor: '#ffffff' },
      st: { fill: '#ffb86b', shapeRadius: 0 },
    },
    svg: {
      w: 220, h: 220,
      cfg: {
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="48" fill="none" stroke="currentColor" stroke-width="6"/><path d="M60 28v34l22 14" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/></svg>',
        tint: '#ffb86b',
        label: '',
      },
      st: { color: '#ffb86b' },
    },
    widget: {
      w: 260, h: 260,
      cfg: { widget: 'moon-phase', accentColor: '#ffb86b', textColor: '#ffffff', trackColor: 'rgba(255,255,255,0.14)', showLabel: true },
      st: { fontSize: 16, fontWeight: 600, color: '#ffffff' },
    },
    'audio-viz': {
      w: 520, h: 200,
      cfg: { mode: 'bars', source: 'demo', bars: 32, color: '#ffb86b', color2: '#7df9c7', trackColor: 'rgba(255,255,255,0.1)', sensitivity: 1, mirror: true },
      st: { color: '#ffb86b' },
    },
    component: {
      w: 320, h: 180,
      cfg: { componentId: '', label: 'Component' },
      st: { color: '#ffffff' },
    },
  };
  const b = base[type];
  return {
    id: newId('el'),
    type,
    name: ELEMENT_TYPE_LABELS[type],
    position: { x: 960, y: 540 },
    size: { width: b.w, height: b.h },
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    z: 1,
    responsive: 'scale',
    style: defaultStyle({ ...b.st, ...style }),
    config: { ...b.cfg, ...config },
    animation: defaultAnimation(),
    ...partial,
  };
}

export function createDesign(name: string, partial: Partial<Design> = {}): Design {
  const now = new Date().toISOString();
  return {
    version: SCHEMA_VERSION,
    id: newId('design'),
    name,
    description: '',
    family: 'Custom',
    origin: 'user',
    createdAt: now,
    updatedAt: now,
    canvas: { width: 1920, height: 1080, background: defaultBackground() },
    elements: [],
    theme: { accent: '#ffb86b' },
    ...partial,
  };
}

export const DEFAULT_SHORTCUTS: ShortcutMap[] = [
  { id: 'exit', label: 'Exit fullscreen / back', accel: 'Escape', scope: 'editor' },
  { id: 'fullscreen', label: 'Test fullscreen', accel: 'Mod+Enter', scope: 'editor' },
  { id: 'save', label: 'Save design', accel: 'Mod+S', scope: 'editor' },
  { id: 'save-as', label: 'Save as new', accel: 'Mod+Shift+S', scope: 'editor' },
  { id: 'undo', label: 'Undo', accel: 'Mod+Z', scope: 'editor' },
  { id: 'redo', label: 'Redo', accel: 'Mod+Y', scope: 'editor' },
  { id: 'duplicate', label: 'Duplicate element', accel: 'Mod+D', scope: 'editor' },
  { id: 'delete', label: 'Delete element', accel: 'Delete', scope: 'editor' },
  { id: 'copy', label: 'Copy element', accel: 'Mod+C', scope: 'editor' },
  { id: 'paste', label: 'Paste element', accel: 'Mod+V', scope: 'editor' },
  { id: 'preview', label: 'Toggle clean preview', accel: 'Space', scope: 'editor' },
  { id: 'open-clock', label: 'Open fullscreen clock (global)', accel: 'Mod+Alt+F', scope: 'global' },
  { id: 'show-app', label: 'Show / hide app (global)', accel: 'Mod+Alt+Space', scope: 'global' },
  { id: 'screensaver', label: 'Start screensaver (global)', accel: 'Mod+Alt+L', scope: 'global' },
  { id: 'next-design', label: 'Next design or playlist item (Clock Mode)', accel: 'Mod+ArrowRight', scope: 'clock' },
  { id: 'prev-design', label: 'Previous design or playlist item (Clock Mode)', accel: 'Mod+ArrowLeft', scope: 'clock' },
  { id: 'open-help', label: 'Open Help', accel: '?', scope: 'general' },
];

export function defaultPixelShiftSettings(): PixelShiftSettings {
  return { enabled: true, amount: 6 };
}

export function defaultNightDimmingSchedule(): NightDimmingSchedule {
  return { enabled: false, start: '22:00', end: '07:00', amount: 0.55, rampMinutes: 10, warmth: 0.6 };
}

export function defaultScreenOffSchedule(): ScreenOffSchedule {
  return { enabled: false, start: '23:00', end: '07:00' };
}

export function defaultAlwaysOnCare(): AlwaysOnCareSettings {
  return {
    pixelShift: defaultPixelShiftSettings(),
    nightDimming: {},
    screenOff: {},
  };
}

export function defaultSettings(): Settings {
  return {
    theme: 'dark',
    clockTheme: 'auto',
    language: 'en',
    defaultEnvironment: 'library',
    defaultDesignId: 'preset-minimal',
    startupLaunch: false,
    uiScale: 1,
    reducedMotion: false,
    animationQuality: 'full',
    frameRateLimit: 60,
    fullscreen: {
      cursorHide: true,
      cursorHideDelay: 3,
      dimming: 0,
      dimAfter: 10,
      alwaysOnTop: false,
      escapeAction: 'exit',
      hideChrome: true,
      backgroundColor: '#000000',
    },
    time: { hourCycle: '24h', timezone: 'local', showSeconds: true, dateFormat: 'long', syncInterval: 1000 },
    storage: { backupOnExport: true, exportFolder: 'Exports', assetFolder: 'Assets' },
    backups: { auto: true, intervalMinutes: 15, keep: 10, maxTotalMB: 50 },
    history: { enabled: true, maxPerDesign: 20 },
    screensaver: { enabled: false, idleMinutes: 10, mode: 'fullscreen', exitOnInput: true },
    care: defaultAlwaysOnCare(),
    accessibility: { highContrast: false, largeText: false, underlineLinks: false, keyboardHints: true },
    performance: { showOverlay: false, showOnClocks: false },
    windows: { saved: [], restoreOnLaunch: true },
    monitors: { assignments: {}, perMonitor: false, overrides: {}, reconcileOnChange: true, dayNight: {}, playlists: {}, knownDisplays: [], parked: {}, fallbackNotice: null, fallbackAck: null },
    shortcuts: DEFAULT_SHORTCUTS.map((s) => ({ ...s })),
    weather: { enabled: false, city: 'Local', latitude: 0, longitude: 0, units: 'metric' },
  };
}

export function createAlarm(partial: Partial<Alarm> = {}): Alarm {
  return {
    id: newId('alarm'),
    label: 'Alarm',
    time: '07:00',
    days: [],
    enabled: true,
    sound: 'chime',
    createdAt: new Date().toISOString(),
    ...partial,
  };
}
