/** Fullscreen Clock — versioned design schema (v1). Pure data, no code. */

export const SCHEMA_VERSION = 1 as const;

export type ElementType =
  | 'digital-clock'
  | 'analog-clock'
  | 'flip-clock'
  | 'binary-clock'
  | 'word-clock'
  | 'date'
  | 'timezone-label'
  | 'city-label'
  | 'utc-offset'
  | 'timezone-clock'
  | 'progress'
  | 'stopwatch'
  | 'countdown'
  | 'pomodoro'
  | 'weather'
  | 'text'
  | 'divider'
  | 'shape';

export interface GradientStop {
  color: string;
  position: number; // 0..1
}

export interface Gradient {
  type: 'linear' | 'radial';
  angle: number; // degrees (linear)
  stops: GradientStop[];
}

export interface ElementShadow {
  enabled: boolean;
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
}

export interface ElementGlow {
  enabled: boolean;
  blur: number;
  color: string;
  intensity: number; // 0..2
}

export interface ElementOutline {
  enabled: boolean;
  width: number;
  color: string;
}

export interface ElementStyle {
  fontFamily: string; // key of FONT_STACKS or "imported:<name>"
  fontSize: number; // logical px on a 1920x1080 canvas
  fontWeight: number;
  fontStyle: 'normal' | 'italic';
  letterSpacing: number; // em
  lineHeight: number;
  textAlign: 'left' | 'center' | 'right';
  textTransform: 'none' | 'uppercase' | 'lowercase';
  color: string;
  colorGradient: Gradient | null;
  background: { enabled: boolean; color: string; gradient: Gradient | null; borderRadius: number; paddingX: number; paddingY: number };
  border: { enabled: boolean; width: number; color: string; radius: number };
  shadow: ElementShadow;
  glow: ElementGlow;
  outline: ElementOutline;
  blur: number; // px
  // shape / divider specifics
  fill: string;
  fillGradient: Gradient | null;
  shapeRadius: number;
}

export interface ElementAnimation {
  type: 'none' | 'fade' | 'slide' | 'scale' | 'rotate' | 'pulse' | 'float' | 'breathe';
  duration: number; // ms
  delay: number; // ms
  easing: string;
  loop: boolean;
  direction: 'up' | 'down' | 'left' | 'right';
  intensity: number;
}

export interface DesignElement {
  id: string;
  type: ElementType;
  name: string;
  position: { x: number; y: number }; // center of box, logical canvas px
  size: { width: number; height: number };
  rotation: number; // degrees
  opacity: number; // 0..1
  visible: boolean;
  locked: boolean;
  z: number;
  responsive: 'scale' | 'anchor';
  style: ElementStyle;
  config: Record<string, unknown>;
  animation: ElementAnimation;
}

export interface ImageBackground {
  src: string; // url or data url (web) / asset:// ref (desktop)
  assetId?: string;
  fit: 'cover' | 'contain' | 'fill' | 'none';
  position: string; // e.g. "50% 50%"
  blur: number;
  brightness: number;
  contrast: number;
  saturation: number;
  opacity: number;
}

export interface VideoBackground {
  src: string;
  assetId?: string;
  fit: 'cover' | 'contain';
  loop: boolean;
  muted: boolean;
  speed: number;
  start: number;
  opacity: number;
}

export interface AnimatedBackground {
  kind: 'aurora' | 'mesh' | 'waves' | 'stars' | 'grid' | 'pulse';
  speed: number;
  color1: string;
  color2: string;
  color3: string;
}

export interface Background {
  type: 'solid' | 'gradient' | 'image' | 'video' | 'animated';
  color: string;
  gradient: Gradient;
  image: ImageBackground;
  video: VideoBackground;
  animated: AnimatedBackground;
  overlay: { enabled: boolean; color: string; opacity: number };
  noise: number; // 0..1
  vignette: number; // 0..1
  scanlines: number; // 0..1
}

export interface Design {
  version: number;
  id: string;
  name: string;
  description: string;
  family: string;
  origin: 'builtin' | 'user' | 'imported';
  presetKey?: string;
  createdAt: string;
  updatedAt: string;
  canvas: { width: number; height: number; background: Background };
  elements: DesignElement[];
  theme: { accent: string };
}

export interface DesignSummary {
  id: string;
  name: string;
  family: string;
  origin: Design['origin'];
  favorite: boolean;
  updatedAt: string;
  elementCount: number;
}

/** One saved snapshot of a design, kept by the design version history. */
export interface DesignVersion {
  id: string;
  designId: string;
  savedAt: string;
  label: string;
  reason: 'save' | 'manual' | 'restore' | 'before-restore';
  design: Design;
}

export type BackupReason = 'auto' | 'manual' | 'pre-restore' | 'pre-import';

/** Metadata of one automatic or manual state backup. */
export interface BackupMeta {
  id: string;
  createdAt: string;
  reason: BackupReason;
  designs: number;
  size: number; // bytes of the stored JSON
}

/** A saved, independent clock window setup (design + display + tone). */
export interface ClockWindowConfig {
  id: string;
  designId: string;
  monitorKey: string | null; // null = primary display
  alwaysOnTop: boolean;
  clockTheme: 'auto' | 'dark' | 'light';
}

/** Per-display overrides on top of the plain design assignment. */
export interface MonitorOverride {
  clockTheme: 'auto' | 'dark' | 'light';
  alwaysOnTop: boolean;
}

/* ---------- App settings, alarms, collections ---------- */

export interface ShortcutMap {
  id: string;
  label: string;
  accel: string; // e.g. "Mod+S"
  scope: 'editor' | 'global';
}

export interface Settings {
  theme: 'dark' | 'light';
  /** Clock tone in Clock Mode, Studio and Library: auto follows the app theme. */
  clockTheme: 'auto' | 'dark' | 'light';
  language: 'en' | 'es' | 'fr' | 'de';
  defaultEnvironment: 'library' | 'studio' | 'clock';
  defaultDesignId: string | null;
  startupLaunch: boolean;
  uiScale: number; // 0.85..1.25
  reducedMotion: boolean;
  animationQuality: 'full' | 'balanced' | 'low';
  frameRateLimit: 30 | 60 | 120;
  fullscreen: {
    cursorHide: boolean;
    cursorHideDelay: number; // seconds
    dimming: number; // 0..0.9
    dimAfter: number; // minutes, 0 = never
    alwaysOnTop: boolean;
    escapeAction: 'exit' | 'editor';
    hideChrome: boolean;
    backgroundColor: string;
  };
  time: {
    hourCycle: '12h' | '24h';
    timezone: string; // "local" or IANA
    showSeconds: boolean;
    dateFormat: 'short' | 'medium' | 'long';
    syncInterval: number; // ms
  };
  storage: {
    backupOnExport: boolean;
    exportFolder: string;
    assetFolder: string;
  };
  /** Automatic backups of the whole app state. */
  backups: {
    auto: boolean;
    intervalMinutes: number; // 1..1440
    keep: number; // newest N backups are kept (1..50)
  };
  /** Design version history. */
  history: {
    enabled: boolean;
    maxPerDesign: number; // versions kept per design (1..100)
  };
  /** Screensaver: after idleMinutes without input the app shows a moving clock or a blank screen. */
  screensaver: {
    enabled: boolean;
    idleMinutes: number; // 1..240
    mode: 'clock' | 'blank';
    exitOnInput: boolean;
  };
  /** Accessibility preferences applied to the whole app. */
  accessibility: {
    highContrast: boolean;
    largeText: boolean;
    underlineLinks: boolean;
    keyboardHints: boolean;
  };
  /** Performance monitoring overlay. */
  performance: {
    showOverlay: boolean;
    showOnClocks: boolean;
  };
  /** Saved independent clock windows. */
  windows: {
    saved: ClockWindowConfig[];
    restoreOnLaunch: boolean;
  };
  monitors: {
    assignments: Record<string, string>; // monitor key (index or id) -> design id
    perMonitor: boolean;
    /** Per-display tone and window overrides, keyed by monitor key. */
    overrides: Record<string, MonitorOverride>;
    /** Drop assignments for missing displays and refresh clock windows when displays change. */
    reconcileOnChange: boolean;
  };
  shortcuts: ShortcutMap[];
  weather: { enabled: boolean; city: string; latitude: number; longitude: number; units: 'metric' | 'imperial' };
}

export interface Alarm {
  id: string;
  label: string;
  time: string; // "HH:MM" 24h
  days: number[]; // 0=Sun..6=Sat; empty = once
  enabled: boolean;
  sound: 'chime' | 'beep' | 'none';
  createdAt: string;
}

export interface Collection {
  id: string;
  name: string;
  designIds: string[];
  createdAt: string;
}

/* ---------- Fonts ---------- */

export const FONT_STACKS: Record<string, { label: string; stack: string }> = {
  sans: {
    label: 'Sans · Segoe UI',
    stack: '"Segoe UI Variable Display", "Segoe UI", Inter, system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif',
  },
  serif: {
    label: 'Serif · Georgia',
    stack: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
  },
  elegant: {
    label: 'Elegant · Didot / Bodoni',
    stack: 'Didot, "Bodoni MT", "Baskerville", "Palatino Linotype", Georgia, serif',
  },
  mono: {
    label: 'Mono · Cascadia / Consolas',
    stack: '"Cascadia Mono", "Cascadia Code", Consolas, "SF Mono", "Roboto Mono", ui-monospace, monospace',
  },
  condensed: {
    label: 'Condensed · Bahnschrift',
    stack: 'Bahnschrift, "DIN Alternate", "Arial Narrow", "Roboto Condensed", "Segoe UI", sans-serif',
  },
  rounded: {
    label: 'Rounded · Trebuchet',
    stack: '"Trebuchet MS", "Segoe UI", "SF Pro Rounded", ui-rounded, sans-serif',
  },
};

export const FONT_OPTIONS = Object.keys(FONT_STACKS);

export function fontStack(key: string): string {
  if (key.startsWith('imported:')) {
    const name = key.slice('imported:'.length);
    return `"${name.replace(/"/g, '')}", "Segoe UI", sans-serif`;
  }
  return FONT_STACKS[key]?.stack ?? FONT_STACKS.sans.stack;
}
