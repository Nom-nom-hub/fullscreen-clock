/** Fullscreen Clock — versioned design schema (v2, responsive layout rules). Pure data, no code. */

export const SCHEMA_VERSION = 2 as const;

export type AspectClass = 'wide' | 'square' | 'portrait';

export type LayoutPinH = 'left' | 'center' | 'right';
export type LayoutPinV = 'top' | 'middle' | 'bottom';
export type LayoutScaleMode = 'width' | 'height' | 'shortest';

/** How one element behaves in one aspect class. Missing classes fall back to scale-and-center. */
export interface ElementLayoutRule {
  pinH: LayoutPinH;
  pinV: LayoutPinV;
  scaleMode: LayoutScaleMode;
  /** Built-in fine tuning multiplier (1 = normal). */
  scale?: number;
  minWidth?: number | null;
  maxWidth?: number | null;
  minHeight?: number | null;
  maxHeight?: number | null;
  hide?: boolean;
  /** Keep the element box inside the safe area for this class. Default true. */
  safe?: boolean;
}

export type ElementLayout = Partial<Record<AspectClass, ElementLayoutRule>>;

/** Safe-area insets as fractions of width and height. */
export interface SafeAreaConfig {
  x: number;
  y: number;
}

export type SafeAreas = Partial<Record<AspectClass, SafeAreaConfig>>;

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
  | 'shape'
  | 'svg'
  | 'widget'
  | 'audio-viz'
  | 'component';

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

export interface ElementEffects {
  preset: 'none' | 'chromatic' | 'glitch' | 'vhs' | 'bloom' | 'pixel';
  intensity: number; // 0..1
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
  /** Post effects rendered around and on top of the element. */
  effects: ElementEffects;
}

export interface ElementAnimation {
  type: 'none' | 'fade' | 'slide' | 'scale' | 'rotate' | 'pulse' | 'float' | 'breathe' | 'blur-in' | 'flip-x' | 'flip-y' | 'wipe' | 'reveal' | 'spring' | 'zoom' | 'glitch';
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
  /** Per-aspect-class layout rules. Missing rule = fallback scale and center. */
  layout?: ElementLayout;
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
  /** 'url' plays a remote https link; 'file' plays a video stored in the app data folder. */
  source: 'url' | 'file';
  src: string;
  assetId?: string;
  /** Original file name, for display in Studio. */
  name?: string;
  /** Small first-frame JPEG data URL. Used as editor preview and reduced-motion still. */
  poster?: string;
  /** Show the poster still instead of playing when Reduce motion is on. */
  stillWhenReducedMotion: boolean;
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

export type ShaderPreset = 'aurora' | 'plasma' | 'waves' | 'ripple' | 'nebula' | 'custom';

/** Animated WebGL shader background. Custom GLSL comes from an installed plugin or the shader editor. */
export interface ShaderBackground {
  preset: ShaderPreset;
  speed: number; // 0.05..5
  intensity: number; // 0..2
  color1: string;
  color2: string;
  color3: string;
  /** Installed plugin shader that supplies the fragment code for preset 'custom'. */
  pluginShaderId?: string;
  /** Raw fragment GLSL for preset 'custom' (validated, no loops without bound). */
  glsl?: string;
}

export interface Background {
  type: 'solid' | 'gradient' | 'image' | 'video' | 'animated' | 'shader';
  color: string;
  gradient: Gradient;
  image: ImageBackground;
  video: VideoBackground;
  animated: AnimatedBackground;
  shader: ShaderBackground;
  overlay: { enabled: boolean; color: string; opacity: number };
  noise: number; // 0..1
  vignette: number; // 0..1
  scanlines: number; // 0..1
}

export type TransitionType = 'none' | 'crossfade' | 'slide' | 'zoom' | 'blur' | 'wipe' | 'flip' | 'glitch';

/** Advanced transition used when variants swap and when a clock enters fullscreen. */
export interface Transition {
  type: TransitionType;
  duration: number; // ms
  easing: string;
}

/* ---------- Timeline animation ---------- */

export type TimelineProperty = 'x' | 'y' | 'scale' | 'rotation' | 'opacity';
export type TimelineEasing = 'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface TimelineKeyframe {
  id: string;
  t: number; // ms from the start of the timeline
  value: number; // px for x/y, multiplier for scale, degrees for rotation, 0..1 for opacity
  easing: TimelineEasing; // easing into this keyframe from the previous one
}

export interface TimelineTrack {
  id: string;
  elementId: string;
  property: TimelineProperty;
  keyframes: TimelineKeyframe[]; // kept sorted by t
}

export interface Timeline {
  duration: number; // ms, 200..600000
  loop: boolean;
  tracks: TimelineTrack[];
}

/* ---------- Design variants ---------- */

/** An alternative version of a design: other elements and optionally another background or accent. */
export interface DesignVariant {
  id: string;
  name: string;
  elements: DesignElement[];
  background?: Background;
  accent?: string;
  durationSec: number; // how long this variant shows when variants rotate
  transition?: Transition;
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
  canvas: { width: number; height: number; background: Background; safeAreas?: SafeAreas };
  elements: DesignElement[];
  theme: { accent: string };
  /** Timeline animation (keyframes per element property). */
  timeline?: Timeline;
  /** Alternative looks. The base design is variant 0. */
  variants?: DesignVariant[];
  /** Rotate through the base design and its variants while the clock plays. */
  variantMode?: 'off' | 'rotate';
  /** Seconds the base design stays on screen when variants rotate (3..86400, default 60). */
  baseDurationSec?: number;
  /** Default transition for variant swaps and clock entry. */
  transition?: Transition;
}

/* ---------- Reusable components ---------- */

export interface ReusableComponent {
  id: string;
  name: string;
  width: number; // logical size of the component box
  height: number;
  /** Elements in component coordinates: (0,0) is the top-left corner of the component box. */
  elements: DesignElement[];
  createdAt: string;
  source: 'user' | 'plugin';
  pluginId?: string;
}

/* ---------- Marketplace ---------- */

export type MarketplaceKind = 'design' | 'plugin';

export interface MarketplaceSource {
  id: string;
  name: string;
  /** URL of the catalog.json file served by the repository. */
  url: string;
  official: boolean;
  addedAt: string;
}

export interface MarketplaceCatalogItem {
  id: string;
  kind: MarketplaceKind;
  name: string;
  version: string;
  author: string;
  description: string;
  tags: string[];
  license: string;
  /** Repository-relative path of the item package JSON. */
  path: string;
  updatedAt: string;
}

export interface MarketplaceCatalog {
  schemaVersion: 1;
  name: string;
  description: string;
  generatedAt: string;
  items: MarketplaceCatalogItem[];
}

export interface MarketplacePluginShader {
  id: string;
  name: string;
  glsl: string; // fragment shader body; the app wraps it with its own header
}

export interface MarketplacePluginPackage {
  kind: 'plugin';
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  license: string;
  designs?: Design[];
  shaders?: MarketplacePluginShader[];
  components?: ReusableComponent[];
}

export interface MarketplaceDesignPackage {
  kind: 'design';
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  license: string;
  design: Design;
}

export type MarketplacePackage = MarketplaceDesignPackage | MarketplacePluginPackage;

/** One installed catalog item. The ids list what it added to local state. */
export interface InstalledMarketplaceItem {
  installId: string;
  catalogId: string;
  sourceId: string;
  kind: MarketplaceKind;
  name: string;
  version: string;
  installedAt: string;
  designIds: string[];
  componentIds: string[];
  shaderIds: string[];
}

export interface CachedCatalog {
  fetchedAt: number;
  catalog: MarketplaceCatalog;
}

export interface MarketplaceData {
  sources: MarketplaceSource[];
  installed: InstalledMarketplaceItem[];
  /** Shaders contributed by installed plugins. */
  shaders: MarketplacePluginShader[];
  /** Last downloaded catalog per source id. */
  catalogs: Record<string, CachedCatalog>;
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

/** Stopwatch, countdown and pomodoro state carried by a full backup and saved state. */
export interface TimerSnapshot {
  stopwatch: { elapsed: number; laps: { index: number; total: number; split: number }[] };
  countdown: { durationMs: number };
  pomodoro: { workMin: number; shortMin: number; longMin: number; intervals: number; completed: number };
}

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

/** Saved identity of a display that has been seen on this device. */
export interface KnownDisplay {
  /** Name + size + position fingerprint (with a suffix for identical displays). */
  key: string;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  scaleFactor: number;
  lastSeenAt: string;
  primary?: boolean;
}

/** One-time plain-language notice shown when a saved display setup cannot be restored as saved. */
export interface DisplayFallbackNotice {
  id: string;
  message: string;
  at: string;
}

/** Allowed rotation lengths for a rotating playlist, in minutes. */
export type PlaylistRotationMinutes = 1 | 5 | 10 | 15 | 30 | 60;

/** One design's local time window in a day playlist. Start is inclusive, end is exclusive. */
export interface PlaylistDayWindow {
  designId: string;
  start: string; // HH:MM
  end: string; // HH:MM; 00:00 means midnight at the end of the day
}

/** Ordered designs shown on one display. Rotates by time or follows time windows. */
export interface DesignPlaylist {
  schemaVersion: number;
  id: string;
  name: string;
  /** Ordered design ids. Missing (deleted) ids are skipped at play time. */
  designIds: string[];
  shape: 'rotate' | 'day';
  rotateMinutes: PlaylistRotationMinutes;
  dayWindows: PlaylistDayWindow[];
  /** Last shown design and slot start, so a restart resumes where it left off. */
  resumeDesignId: string | null;
  resumeAt: number | null;
  createdAt: string;
  updatedAt: string;
}

/** Automatic day/night design choice for one display. Times are local HH:MM. */
export interface DayNightSchedule {
  enabled: boolean;
  dayDesignId: string | null;
  nightDesignId: string | null;
  dayStart: string;
  nightStart: string;
}

/** Slow, stepped pixel shift that protects OLED and plasma panels from burn-in. */
export interface PixelShiftSettings {
  enabled: boolean;
  amount: number; // maximum offset in CSS pixels (2..20)
}

/** Night dimming schedule for one display. Times are local HH:MM. */
export interface NightDimmingSchedule {
  enabled: boolean;
  start: string; // local HH:MM when dimming begins
  end: string; // local HH:MM when dimming ends
  amount: number; // target dark overlay opacity at full night (0.1..0.9)
  rampMinutes: number; // smooth ramp in and out of the night window (0..60)
  warmth: number; // 0..1 colour temperature shift strength
}

/** Screen off hours for one display. Blank while inside the window, on again outside it. */
export interface ScreenOffSchedule {
  enabled: boolean;
  start: string; // local HH:MM when the screen goes black
  end: string; // local HH:MM when the clock comes back
}

/** Always-on care settings: burn-in protection, night dimming and screen off hours. */
export interface AlwaysOnCareSettings {
  pixelShift: PixelShiftSettings;
  /** Night dimming per display, keyed like monitors.dayNight ('primary' on one display). */
  nightDimming: Record<string, NightDimmingSchedule>;
  /** Screen off hours per display, keyed like monitors.dayNight. */
  screenOff: Record<string, ScreenOffSchedule>;
}

/* ---------- App settings, alarms, collections ---------- */

export interface ShortcutMap {
  id: string;
  label: string;
  accel: string; // e.g. "Mod+S"
  scope: 'editor' | 'global' | 'clock' | 'general';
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
    /** Total size cap in MB for automatic and manual local copies (1..500). */
    maxTotalMB: number;
  };
  /** Design version history. */
  history: {
    enabled: boolean;
    maxPerDesign: number; // versions kept per design (1..100)
  };
  /** Screensaver: after idleMinutes without input the app shows a fullscreen clock, moving clock or blank screen. */
  screensaver: {
    enabled: boolean;
    idleMinutes: number; // 1..240
    mode: 'fullscreen' | 'clock' | 'blank';
    /** Kept for old saved data. Any key or mouse movement always exits the screensaver. */
    exitOnInput: boolean;
  };
  /** Always-on care for clocks left running for hours or days. */
  care: AlwaysOnCareSettings;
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
    /** Automatic day/night design per display, keyed like assignments (or 'primary' on one display). */
    dayNight: Record<string, DayNightSchedule>;
    /** Playlist assigned to a display, keyed like assignments. Takes the place of its design. */
    playlists: Record<string, string>;
    /** Displays remembered by name, size and position, including ones that are not connected now. */
    knownDisplays?: KnownDisplay[];
    /** Saved design or playlist for a display that is not connected: key -> design:<id> | playlist:<id>. */
    parked?: Record<string, string>;
    /** One-line fallback notice waiting to be read; shown once until dismissed. */
    fallbackNotice?: DisplayFallbackNotice | null;
    /** Id of a fallback notice the user accepted with "Keep this". */
    fallbackAck?: string | null;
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
