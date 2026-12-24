import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../components/ui';
import { Button, Modal } from '../components/ui';
import { Library, openDesignInStudio } from '../library/Library';
import { DesignStudio } from '../editor/DesignStudio';

// Secondary screens load on first use so the Library can paint sooner.
const ClockMode = lazy(() => import('../clock-mode/ClockMode').then((m) => ({ default: m.ClockMode })));
const Settings = lazy(() => import('../settings/Settings').then((m) => ({ default: m.Settings })));
const Utilities = lazy(() => import('../utilities/Utilities').then((m) => ({ default: m.Utilities })));
const Marketplace = lazy(() => import('../marketplace/Marketplace').then((m) => ({ default: m.Marketplace })));
import { appStore, useApp } from '../store/appStore';
import { editorStore, useEditor } from '../store/editorStore';
import type { Design } from '../schema/types';
import { registerStoredFonts } from '../storage/state';
import { timeService } from '../clock/time';
import { careDisplayKey } from '../services/alwaysOnCare';
import { utilities } from '../services/timers';
import { notify, onToast, playAlarmSound, toast, type ToastEvent } from '../services/notify';
import { applyClockWindowUpdates, clearPendingFscFile, clearPendingOpenDesign, closeClockWindow, getClockWindowUpdate, isDesktop, matchesAccel, onDesktopEvent, openClockWindow, openInStudio, refreshClockWindows, registerGlobalShortcuts, showMainWindow, takePendingFscFile, takePendingOpenDesign, tryListClockWindows, listMonitors, type MonitorInfo } from '../services/desktop';
import { assignedMonitorFor, monitorKey, migrateSavedWindowKeys, savedWindowRestoreTarget } from '../services/monitors';
import { applyDisplayReconcile, keepFallbackSetup, migrateDisplayKeyedMap, reconcileDisplaySetup } from '../services/displays';
import { playlistForMonitor } from '../services/playlist';
import { effectiveDesignForMonitor, planClockWindowScheduleUpdates, scheduleForMonitor } from '../services/dayNight';
import { useMinuteNow } from '../services/useMinuteNow';
import { hydrateVideoAssets } from '../services/videoBackground';
import { idleWhenFree } from '../services/idle';
import { checkForUpdate } from '../services/updater';
import { applyAccessibility } from '../services/accessibility';
import { perfResync } from '../services/perf';
import { startResumeWatcher } from '../services/resume';
import { applyScheduleToScreensaverTargets, isScreensaverDue, scheduledDesignForScreensaver, screensaverMonitorTargets } from '../services/screensaver';
import { PerfOverlay } from '../components/PerfOverlay';
import { ScreensaverOverlay } from '../components/ScreensaverOverlay';
import { createAppSettingsNavigationListener, goToSettings, rememberSettingsSection } from '../services/navigate';
import { CommandPalette } from '../components/CommandPalette';
import { ShortcutsSheet } from '../components/ShortcutsSheet';
import { HelpScreen } from '../components/HelpScreen';
import { buildPaletteItems, loadRecentPaletteIds, rememberPaletteId, type PaletteItem } from '../services/palette';
import { isTypingTarget } from '../services/focusTrap';
import { guardOpenDesign } from '../services/openDesign';
import { PendingOpenQueue, startPendingOpenHandshake, takeReadyOpenDesign } from '../services/pendingOpen';
import { PendingFscQueue, startPendingFscHandshake, type PendingFscOpen } from '../services/shareOpen';

type Env = 'library' | 'studio' | 'utilities' | 'marketplace' | 'settings';

const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
const isClockWindowUrl = urlParams.get('env') === 'clock';
const urlDesignId = urlParams.get('design');
const urlMonitorId = urlParams.get('monitor');

interface ClockSession {
  design: Design;
  sourceId: string | null;
  /** Playlist assigned to the target display, when one is active. */
  playlistId?: string | null;
  monitorId: number | null;
  desktopWindow: boolean;
  monitorName?: string;
  /** Stable display key matching always-on care schedules. */
  monitorKey?: string | null;
}

let toastSeq = 0;

function monitorSignature(list: MonitorInfo[]): string {
  return list
    .map((m) => `${m.id}:${m.key ?? ''}:${m.width}x${m.height}:${m.x},${m.y}:${m.name}:${m.isPrimary ? 1 : 0}:${m.virtual ? 1 : 0}:${m.scaleFactor}`)
    .join('|');
}

/** Reconcile saved display identities, parking, fallback and care keys against the current displays. */
function reconcileMonitorsIntoStore(ms: MonitorInfo[]): void {
  if (!ms.length) return;
  const cur = appStore.state.settings;
  const designs = appStore.state.designs;
  const playlists = appStore.state.playlists;
  const rec = reconcileDisplaySetup({
    monitors: ms,
    assignments: cur.monitors.assignments,
    playlists: cur.monitors.playlists,
    overrides: cur.monitors.overrides,
    dayNight: cur.monitors.dayNight,
    knownDisplays: cur.monitors.knownDisplays,
    parked: cur.monitors.parked,
    fallbackAck: cur.monitors.fallbackAck,
    fallbackNotice: cur.monitors.fallbackNotice,
    defaultDesignId: cur.defaultDesignId,
    designIds: designs.map((d) => d.id),
    designNames: Object.fromEntries(designs.map((d) => [d.id, d.name])),
    playlistIds: playlists.map((p) => p.id),
    savedWindows: cur.windows.saved,
  });
  let latest = rec.changed ? applyDisplayReconcile(cur, rec) : cur;
  // Keep per-display care schedules attached to the same display after the identity change.
  const nightDimming = migrateDisplayKeyedMap(latest.care.nightDimming, ms, true);
  const screenOff = migrateDisplayKeyedMap(latest.care.screenOff, ms, true);
  if (JSON.stringify(nightDimming) !== JSON.stringify(latest.care.nightDimming) || JSON.stringify(screenOff) !== JSON.stringify(latest.care.screenOff)) {
    latest = { ...latest, care: { ...latest.care, nightDimming, screenOff } };
  }
  const savedWindows = migrateSavedWindowKeys(ms, latest.windows.saved);
  if (savedWindows !== latest.windows.saved) latest = { ...latest, windows: { ...latest.windows, saved: savedWindows } };
  if (latest !== cur) {
    appStore.updateSettings(latest);
  }
}

function leaveBrowserFullscreen(): void {
  if (typeof document !== 'undefined' && document.fullscreenElement) {
    void document.exitFullscreen().catch(() => undefined);
  }
}

function idleAfterPaint(fn: () => void): void {
  if (typeof window === 'undefined') return;
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
  if (typeof ric === 'function') {
    ric(fn, { timeout: 1500 });
    return;
  }
  window.setTimeout(fn, 300);
}

const screenFallback = (
  <div className="page" style={{ display: 'grid', placeItems: 'center', color: 'var(--text-3)' }}>
    <span>Loading…</span>
  </div>
);

export function App() {
  const app = useApp();
  const editor = useEditor();
  const [env, setEnv] = useState<Env>('library');
  const [clock, setClock] = useState<ClockSession | null>(null);
  const [toasts, setToasts] = useState<(ToastEvent & { id: number })[]>([]);
  const [pending, setPending] = useState<{ label: string; run: () => void } | null>(null);
  const prevEnv = useRef<Env>('library');
  const startupDone = useRef(false);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [screenSaverOn, setScreenSaverOn] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [paletteRecents, setPaletteRecents] = useState<string[]>(() => loadRecentPaletteIds());
  const lastInputRef = useRef(Date.now());
  const screenSaverOnRef = useRef(false);
  screenSaverOnRef.current = screenSaverOn;
  const saverLabelsRef = useRef<string[]>([]);
  const saverStartingRef = useRef(false);
  const saverGenRef = useRef(0);
  const startScreensaverRef = useRef<() => void>(() => undefined);
  const restoredWindows = useRef(false);
  const monitorsSigRef = useRef('');
  const windowScheduleBusyRef = useRef(false);
  const windowSchedulePendingRef = useRef(false);
  const windowScheduleGenRef = useRef(0);
  const urlTheme = urlParams.get('theme');
  const [clockWindowTheme, setClockWindowTheme] = useState<'auto' | 'dark' | 'light'>(urlTheme === 'light' || urlTheme === 'dark' ? urlTheme : 'auto');
  const minuteNow = useMinuteNow();
  const openDesignRef = useRef<(id: string) => void>(() => undefined);
  const paletteItems = useMemo(
    () =>
      buildPaletteItems({
        env,
        designs: app.designs.map((d) => ({ id: d.id, name: d.name, origin: d.origin })),
        editorDesignId: editor.design?.id ?? null,
        editorDirty: editor.dirty,
        editorBuiltin: editor.isBuiltin,
        defaultDesignId: app.settings.defaultDesignId,
      }),
    [env, app.designs, editor.design?.id, editor.dirty, editor.isBuiltin, app.settings.defaultDesignId]
  );
  const pendingQueueRef = useRef<PendingOpenQueue>(new PendingOpenQueue());
  const openRefArmed = useRef(false);
  const tryOpenPendingRef = useRef<() => void>(() => undefined);
  const fscQueueRef = useRef<PendingFscQueue>(new PendingFscQueue());
  const tryFscPendingRef = useRef<() => void>(() => undefined);
  const requestEnvRef = useRef<(next: Env, onAccepted?: () => void) => void>(() => undefined);
  const [incomingFsc, setIncomingFsc] = useState<(PendingFscOpen & { key: number }) | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('fsc.sidebar.collapsed');
      if (saved === '1') return true;
      if (saved === '0') return false;
      // Narrow windows start as an icon rail until the user presses Expand.
      return typeof window !== 'undefined' && window.matchMedia('(max-width: 1080px)').matches;
    } catch {
      return false;
    }
  });
  // Keep the sidebar preference in sync with other open windows/tabs.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'fsc.sidebar.collapsed' && e.key !== null) return;
      let value = e.newValue;
      if (e.key === null) {
        try {
          value = localStorage.getItem('fsc.sidebar.collapsed');
        } catch {
          value = null;
        }
      }
      setSidebarCollapsed(value === '1' || (value !== '0' && window.matchMedia('(max-width: 1080px)').matches));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const toggleSidebar = () => {
    setSidebarCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem('fsc.sidebar.collapsed', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const marketplaceWarmRef = useRef(false);

  /* ---------------- Boot ---------------- */
  useEffect(() => {
    void appStore.init();
    // Font and video asset lookups are not needed for the first Library paint.
    idleAfterPaint(() => {
      void registerStoredFonts();
      void hydrateVideoAssets();
    });
  }, []);

  // Once the Library is on screen, warm the Marketplace chunk and the first previews when the machine is free.
  useEffect(() => {
    if (!app.ready || env !== 'library' || clock || isClockWindowUrl || marketplaceWarmRef.current) return;
    let cancelled = false;
    const cancel = idleWhenFree(() => {
      if (cancelled || marketplaceWarmRef.current) return;
      marketplaceWarmRef.current = true;
      void import('../marketplace/Marketplace')
        .then(() => import('../marketplace/warm'))
        .then((m) => m.warmMarketplacePreviews())
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, [app.ready, env, clock]);

  /* ---------------- Monitor detection: refresh when displays change at runtime ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl) return;
    let cancelled = false;
    const apply = (ms: MonitorInfo[]) => {
      if (cancelled || ms.length === 0) return;
      const sig = monitorSignature(ms);
      setMonitors((prev) => (monitorSignature(prev) === sig ? prev : ms));
      if (sig === monitorsSigRef.current) return;
      monitorsSigRef.current = sig;
      reconcileMonitorsIntoStore(ms);
      // Re-place open clock windows on the displays that match their saved identity.
      if (isDesktop()) void refreshClockWindows();
    };
    const refresh = () => {
      if (cancelled || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
      void listMonitors().then(apply).catch(() => undefined);
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('resize', refresh);
    window.addEventListener('fsc:refresh-monitors', refresh);
    document.addEventListener('visibilitychange', refresh);
    const onOrientation = () => refresh();
    window.screen?.orientation?.addEventListener?.('change', onOrientation);
    const iv = window.setInterval(refresh, 3000);
    let stopDisplayEvent = () => undefined as void;
    if (isDesktop()) {
      void onDesktopEvent('displays-changed', () => {
        if (!cancelled) {
          monitorsSigRef.current = '';
          refresh();
        }
      }).then((un) => {
        if (cancelled) un();
        else stopDisplayEvent = un;
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('resize', refresh);
      window.removeEventListener('fsc:refresh-monitors', refresh);
      document.removeEventListener('visibilitychange', refresh);
      window.screen?.orientation?.removeEventListener?.('change', onOrientation);
      window.clearInterval(iv);
      stopDisplayEvent();
    };
  }, [app.ready]);

  /* ---------------- Marketplace: push components/shaders to the renderers, refresh catalog ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl) return;
    appStore.syncRuntimeRegistries();
    void appStore.syncMarketplace(false);
  }, [app.ready]);

  /* ---------------- Apply appearance + performance settings ---------------- */
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = app.settings.theme;
    root.dataset.reducedMotion = app.settings.reducedMotion ? 'true' : 'false';
    root.style.setProperty('--ui-scale', String(app.settings.uiScale));
    timeService.setFrameRateLimit(app.settings.frameRateLimit);
  }, [app.settings.theme, app.settings.reducedMotion, app.settings.uiScale, app.settings.frameRateLimit]);

  /* ---------------- Accessibility preferences → root attributes ---------------- */
  useEffect(() => {
    applyAccessibility(app.settings);
  }, [
    app.settings.accessibility.highContrast,
    app.settings.accessibility.largeText,
    app.settings.accessibility.underlineLinks,
    app.settings.accessibility.keyboardHints,
  ]);

  /* ---------------- Automatic backups (main window only) ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl) return;
    const tick = () => void appStore.autoBackupTick();
    const first = window.setTimeout(tick, 8000);
    const iv = window.setInterval(tick, 60000);
    const onVis = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [app.ready]);

  /* ---------------- Restore saved clock windows on launch (Windows app) ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl || !isDesktop() || restoredWindows.current) return;
    restoredWindows.current = true;
    const cfg = appStore.state.settings.windows;
    if (!cfg?.restoreOnLaunch || !Array.isArray(cfg.saved) || cfg.saved.length === 0) return;
    void (async () => {
      const ms = monitors.length ? monitors : await listMonitors();
      for (const w of cfg.saved) {
        if (!w || !appStore.getDesign(w.designId)) continue;
        const target = savedWindowRestoreTarget(ms, w.monitorKey);
        const monitor = target.monitor;
        let designId = w.designId;
        if (monitor) {
          const cur = appStore.state.settings;
          const chosen = effectiveDesignForMonitor({
            monitor,
            totalMonitors: ms.length,
            schedules: cur.monitors.dayNight,
            assignments: cur.monitors.assignments,
            defaultDesignId: cur.defaultDesignId,
            requestedDesignId: w.designId,
            now: Date.now(),
            designExists: (id) => !!appStore.getDesign(id),
            playlists: cur.monitors.playlists,
            playlistList: appStore.state.playlists,
          });
          if (chosen) designId = chosen;
        }
        windowScheduleGenRef.current += 1;
        void openClockWindow(designId, target.monitorId, target.displayKey, w.clockTheme ?? 'auto', !!w.alwaysOnTop);
      }
    })();
  }, [app.ready]);

  /* ---------------- Day/night schedule: update every open clock window in place at a switch ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl || !isDesktop() || monitors.length === 0) return;
    let cancelled = false;
    let timer: number | null = null;
    const run = async (attempt = 0): Promise<void> => {
      if (cancelled) return;
      if (windowScheduleBusyRef.current) {
        // A newer settings or minute change arrived mid-pass; run again when this pass ends.
        windowSchedulePendingRef.current = true;
        return;
      }
      windowScheduleBusyRef.current = true;
      try {
        const gen = windowScheduleGenRef.current;
        const list = await tryListClockWindows();
        if (cancelled || !list) return;
        const updates = planClockWindowScheduleUpdates(list, monitors, appStore.state.settings, Date.now(), (id) => !!appStore.getDesign(id), appStore.state.playlists);
        if (updates.length > 0) {
          const applied = await applyClockWindowUpdates(updates.map((u) => ({
            label: u.label,
            designId: u.designId,
            theme: u.theme,
            design: appStore.getDesign(u.designId),
          })));
          // A partial batch (for example one window closed mid-pass) gets one reconcile try.
          if (!applied && attempt < 1) {
            windowSchedulePendingRef.current = true;
            return;
          }
        }
        // A clock window opened while this pass ran missed the event; plan once more so it gets the right design.
        if (!cancelled && windowScheduleGenRef.current !== gen && attempt < 1) {
          windowSchedulePendingRef.current = true;
        }
      } catch {
        /* a failed update is retried on the next settings or time change */
      } finally {
        windowScheduleBusyRef.current = false;
        if (windowSchedulePendingRef.current && !cancelled) {
          windowSchedulePendingRef.current = false;
          window.setTimeout(() => void run(0), 60);
        }
      }
    };
    // Any clock open (Library, Settings, restore, tray) makes the main window plan once more after creation.
    const onWindowOpened = () => {
      windowScheduleGenRef.current += 1;
      windowSchedulePendingRef.current = true;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), 320);
    };
    window.addEventListener('fsc:clock-window-opened', onWindowOpened);
    // Coalesce rapid settings changes and align the real switch with the minute tick done by useMinuteNow.
    timer = window.setTimeout(() => void run(), 120);
    return () => {
      cancelled = true;
      window.removeEventListener('fsc:clock-window-opened', onWindowOpened);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [app.ready, minuteNow, app.settings.monitors, app.settings.defaultDesignId, monitors, app.playlists]);

  /* ---------------- Clock window: accept in-place design/tone updates from the shell ---------------- */
  useEffect(() => {
    if (!app.ready || !isClockWindowUrl || !isDesktop()) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const applyUpdate = (payload: { designId: string | null; theme?: string | null; design?: unknown } | null) => {
      if (cancelled || !payload) return;
      // Prefer the current design snapshot carried by the shell so edits made after this window opened are shown.
      const incoming = payload.design && typeof payload.design === 'object' && !Array.isArray(payload.design)
        ? payload.design as Design
        : undefined;
      const design = incoming
        ?? (payload.designId ? appStore.getDesign(payload.designId) : undefined)
        ?? appStore.getDesign(appStore.state.settings.defaultDesignId)
        ?? appStore.state.designs[0];
      if (!design) return;
      setClockWindowTheme(payload.theme === 'light' || payload.theme === 'dark' ? payload.theme : 'auto');
      setClock((c) => ({
        design: JSON.parse(JSON.stringify(design)),
        sourceId: design.id,
        playlistId: c?.playlistId ?? null,
        monitorId: c?.monitorId ?? (urlMonitorId ? Number(urlMonitorId) : null),
        desktopWindow: c?.desktopWindow ?? true,
        monitorName: c?.monitorName,
        monitorKey: c?.monitorKey ?? null,
      }));
    };
    void onDesktopEvent<{ designId: string | null; theme?: string | null; design?: unknown }>('clock-update', applyUpdate).then((un) => {
      if (cancelled) {
        un();
        return;
      }
      cleanup = un;
      // Catch an update emitted while this page was still loading (emit succeeds before listeners exist).
      void (async () => {
        try {
          const label = await import('@tauri-apps/api/window').then((m) => m.getCurrentWindow().label);
          if (cancelled || !label) return;
          const pendingUpdate = await getClockWindowUpdate(label);
          if (!cancelled && pendingUpdate) applyUpdate(pendingUpdate);
        } catch {
          /* no pending update is normal */
        }
      })();
    });
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [app.ready]);

  /* ---------------- Keep an in-window clock on the scheduled design ---------------- */
  useEffect(() => {
    if (!clock || isClockWindowUrl) return;
    const cur = appStore.state.settings;
    const monitor = clock.monitorId !== null
      ? monitors.find((m) => m.id === clock.monitorId)
      : monitors.find((m) => m.isPrimary) ?? monitors[0];
    if (!monitor) return;
    if (playlistForMonitor(cur.monitors.playlists, monitor)) return;
    const schedule = scheduleForMonitor(cur.monitors.dayNight, monitor, monitors.length);
    if (!schedule?.enabled) return;
    const nextId = effectiveDesignForMonitor({
      monitor,
      totalMonitors: monitors.length,
      schedules: cur.monitors.dayNight,
      assignments: cur.monitors.assignments,
      defaultDesignId: cur.defaultDesignId,
      requestedDesignId: clock.sourceId ?? clock.design.id,
      now: minuteNow,
      designExists: (id) => !!appStore.getDesign(id),
      playlists: cur.monitors.playlists,
      playlistList: appStore.state.playlists,
    });
    const next = nextId ? appStore.getDesign(nextId) : null;
    if (next && next.id !== clock.design.id) {
      setClock((c) => (c ? { ...c, design: JSON.parse(JSON.stringify(next)), sourceId: next.id } : c));
    }
  }, [clock, minuteNow, monitors, app.settings.monitors, app.settings.defaultDesignId, app.playlists]);

  /* ---------------- Sleep / resume: resync timers, monitors and clock windows ---------------- */
  useEffect(() => {
    if (!app.ready) return;
    const onResume = () => {
      perfResync();
      timeService.resync();
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('fsc:resume'));
      if (isDesktop()) void refreshClockWindows();
      listMonitors()
        .then((ms) => {
          if (isClockWindowUrl || ms.length === 0) return;
          monitorsSigRef.current = monitorSignature(ms);
          setMonitors(ms);
          reconcileMonitorsIntoStore(ms);
        })
        .catch(() => undefined);
    };
    const stop = startResumeWatcher(onResume);
    let cleanups: (() => void)[] = [];
    let cancelled = false;
    if (isDesktop()) {
      void onDesktopEvent('system-resume', () => {
        if (!cancelled) onResume();
      }).then((un) => cleanups.push(un));
    }
    return () => {
      cancelled = true;
      stop();
      cleanups.forEach((fn) => fn());
      cleanups = [];
    };
  }, [app.ready]);

  /* ---------------- Screensaver idle watcher (main window) ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl) return;
    lastInputRef.current = Date.now();
    const onInput = () => {
      lastInputRef.current = Date.now();
      // Any input cancels a pending launch and closes any saver windows already open.
      saverGenRef.current += 1;
      if (saverLabelsRef.current.length > 0) {
        const labels = [...saverLabelsRef.current];
        saverLabelsRef.current = [];
        for (const label of labels) void closeClockWindow(label);
      }
      // Any input always dismisses the screensaver; it never traps the user.
      setScreenSaverOn(false);
    };
    const events: (keyof WindowEventMap)[] = ['mousemove', 'pointerdown', 'keydown', 'touchstart', 'wheel'];
    events.forEach((ev) => window.addEventListener(ev, onInput, { capture: true, passive: true }));
    const tick = async () => {
      const cfg = appStore.state.settings.screensaver;
      if (!cfg) return;
      // Fullscreen screensaver clock windows on the desktop: wait until they all close,
      // then restart the idle count so it does not pop straight back open.
      if (isDesktop() && cfg.mode === 'fullscreen' && saverLabelsRef.current.length > 0) {
        const open = await tryListClockWindows();
        // If the lookup failed, keep tracking the labels instead of treating the windows as closed.
        if (open === null) return;
        const still = open.some((w) => saverLabelsRef.current.includes(w.label));
        if (!still) {
          saverLabelsRef.current = [];
          lastInputRef.current = Date.now();
        }
        return;
      }
      if (screenSaverOnRef.current || saverStartingRef.current) return;
      if (isScreensaverDue(lastInputRef.current, Date.now(), cfg.idleMinutes, cfg.enabled)) startScreensaverRef.current();
    };
    const iv = window.setInterval(() => void tick(), 5000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, onInput, true));
      window.clearInterval(iv);
    };
  }, [app.ready]);

  /* ---------------- Command palette, shortcuts sheet and help hotkeys ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (screenSaverOnRef.current) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      // Ctrl+K works even while typing in a text field.
      if (mod && !e.altKey && !e.shiftKey && key === 'k') {
        if (clock) return;
        e.preventDefault();
        if (paletteOpen) {
          setPaletteOpen(false);
          return;
        }
        // Do not stack the palette over another open dialog.
        if (typeof document !== 'undefined' && document.querySelector('.modal-backdrop')) return;
        setShortcutsOpen(false);
        setHelpOpen(false);
        setPaletteOpen(true);
        return;
      }
      if (clock || paletteOpen || shortcutsOpen || helpOpen) return;
      // Single-key shortcuts and F1 stay quiet while the user is typing.
      if (isTypingTarget(e.target)) return;
      const isQuestion = e.key === '?' || (e.key === '/' && e.shiftKey);
      if (isQuestion || e.key === 'F1') {
        if (typeof document !== 'undefined' && document.querySelector('.modal-backdrop')) return;
        e.preventDefault();
        if (isQuestion) setShortcutsOpen(true);
        else setHelpOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [app.ready, clock, paletteOpen, shortcutsOpen, helpOpen]);

  /* ---------------- Register the saved global shortcuts after settings load ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl || !isDesktop()) return;
    const sc = appStore.state.settings.shortcuts;
    const accel = (id: string, fallback: string) => sc.find((x) => x.id === id)?.accel ?? fallback;
    void registerGlobalShortcuts(accel('open-clock', 'Mod+Alt+F'), accel('show-app', 'Mod+Alt+Space'), accel('screensaver', 'Mod+Alt+L'));
  }, [app.ready]);

  /* ---------------- Screensaver hotkey + Settings button ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl) return;
    const onStart = () => startScreensaverRef.current();
    window.addEventListener('fsc:screensaver', onStart);
    let onKey: ((e: KeyboardEvent) => void) | null = null;
    if (!isDesktop()) {
      onKey = (e: KeyboardEvent) => {
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
        const accel = appStore.state.settings.shortcuts.find((s) => s.id === 'screensaver')?.accel ?? 'Mod+Alt+L';
        if (!matchesAccel(e, accel)) return;
        e.preventDefault();
        startScreensaverRef.current();
      };
      window.addEventListener('keydown', onKey);
    }
    return () => {
      window.removeEventListener('fsc:screensaver', onStart);
      if (onKey) window.removeEventListener('keydown', onKey);
    };
  }, [app.ready]);

  /* ---------------- First-run routing ---------------- */
  useEffect(() => {
    if (!app.ready || startupDone.current) return;
    startupDone.current = true;
    if (isClockWindowUrl) {
      const show = (d: Design, monitorId: number | null, playlistId: string | null = null, monitorKey: string = 'primary') => {
        setClock({ design: JSON.parse(JSON.stringify(d)), sourceId: d.id, playlistId, monitorId, desktopWindow: isDesktop(), monitorKey });
      };
      const fallback = appStore.getDesign(urlDesignId) ?? appStore.getDesign(appStore.state.settings.defaultDesignId) ?? appStore.state.designs[0];
      const urlMid = urlMonitorId ? Number(urlMonitorId) : null;
      if (!fallback) return;
      if (!isDesktop()) {
        show(fallback, urlMid, null, 'primary');
        return;
      }
      // Resolve the schedule again in the new window itself, so a window opened at a switch still gets the right design.
      void (async () => {
        let monitorId = urlMid;
        let design = fallback;
        let playlistId: string | null = null;
        let displayKey = 'primary';
        try {
          const ms = await listMonitors();
          const monitor = (monitorId !== null ? ms.find((m) => m.id === monitorId) : undefined)
            ?? ms.find((m) => m.isPrimary)
            ?? ms[0];
          if (monitor) {
            if (monitorId === null) monitorId = monitor.id;
            displayKey = careDisplayKey(monitor, ms.length);
            const cur = appStore.state.settings;
            playlistId = playlistForMonitor(cur.monitors.playlists, monitor);
            const chosenId = effectiveDesignForMonitor({
              monitor,
              totalMonitors: ms.length,
              schedules: cur.monitors.dayNight,
              assignments: cur.monitors.assignments,
              defaultDesignId: cur.defaultDesignId,
              requestedDesignId: fallback.id,
              now: Date.now(),
              designExists: (id) => !!appStore.getDesign(id),
              playlists: cur.monitors.playlists,
              playlistList: appStore.state.playlists,
            });
            const chosen = chosenId ? appStore.getDesign(chosenId) : undefined;
            if (chosen) design = chosen;
          }
        } catch {
          /* keep the URL design when the display list is unavailable */
        }
        show(design, monitorId, playlistId, displayKey);
      })();
      return;
    }
    const def = appStore.state.settings.defaultEnvironment;
    if (def === 'studio') {
      const d = appStore.getDesign(appStore.state.settings.defaultDesignId) ?? appStore.state.designs[0];
      if (d) {
        editorStore.open(d);
        setEnv('studio');
      }
    } else if (def === 'clock') {
      const d = appStore.getDesign(appStore.state.settings.defaultDesignId) ?? appStore.state.designs[0];
      if (d) openClockInternal(d, null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.ready]);

  /* ---------------- In-app updates (Windows app): silent check on launch ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl || !isDesktop()) return;
    const t = window.setTimeout(() => {
      void checkForUpdate().then((s) => {
        if (s.stage === 'available' && s.version) {
          toast({ title: `Update ${s.version} is available`, body: 'Open Settings → About to install it. Your designs stay as they are.', tone: 'info' });
        }
      });
    }, 6000);
    return () => window.clearTimeout(t);
  }, [app.ready]);

  /* ---------------- Timer events → notifications ---------------- */
  useEffect(() => {
    if (!app.ready) return;
    const unsubTick = timeService.subscribe(() => utilities.tick(), 250);
    const unsubEvents = utilities.onEvent((e) => {
      if (e.kind === 'countdown-done') {
        void notify('Countdown finished', 'Time is up.');
        playAlarmSound('chime');
      } else if (e.kind === 'pomodoro-done') {
        if (e.phase === 'work') {
          void notify('Focus session complete', 'Good work. Take a break.');
          playAlarmSound('chime');
        } else {
          void notify('Break is over', 'Ready for the next focus session?');
          playAlarmSound('beep');
        }
      }
    });
    return () => {
      unsubTick();
      unsubEvents();
    };
  }, [app.ready]);

  /* ---------------- Alarms ---------------- */
  useEffect(() => {
    if (!app.ready || isClockWindowUrl) return;
    const fired = new Set<string>();
    const check = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const hm = `${hh}:${mm}`;
      const dayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
      for (const a of appStore.state.alarms) {
        if (!a.enabled || a.time !== hm) continue;
        if (a.days.length && !a.days.includes(now.getDay())) continue;
        const fk = `${a.id}|${dayKey}|${hm}`;
        if (fired.has(fk)) continue;
        fired.add(fk);
        void notify(`Alarm · ${a.label}`, `It is ${a.time}.`);
        playAlarmSound(a.sound);
        if (a.days.length === 0) appStore.updateAlarm(a.id, { enabled: false });
      }
      if (fired.size > 300) fired.clear();
    };
    const t = window.setInterval(check, 1000);
    check();
    return () => window.clearInterval(t);
  }, [app.ready]);

  /* ---------------- Toasts ---------------- */
  useEffect(
    () =>
      onToast((t) => {
        const id = ++toastSeq;
        setToasts((cur) => [...cur.slice(-3), { ...t, id }]);
        window.setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== id)), t.tone === 'error' ? 7000 : 4200);
      }),
    []
  );

  /* ---------------- Desktop tray / shortcut events ---------------- */
  useEffect(() => {
    if (isClockWindowUrl) return;
    let cleanups: (() => void)[] = [];
    let cancelled = false;
    void onDesktopEvent<string>('navigate', (target) => {
      if (cancelled) return;
      if (target === 'clock') openDefaultClock();
      if (target === 'studio') openDesignGuarded(appStore.state.settings.defaultDesignId ?? appStore.state.designs[0]?.id);
      if (target === 'library') requestEnv('library');
      if (target === 'settings') requestEnv('settings');
      if (target === 'utilities') requestEnv('utilities');
      if (target === 'marketplace') requestEnv('marketplace');
    }).then((un) => cleanups.push(un));
    // Edit in Studio handshake: register the live listener first, then read the
    // shell's pending slot. A request stored during boot is received live or
    // taken after the listener exists; focus, visibility and a timer retry it.
    if (isDesktop()) {
      void startPendingOpenHandshake({
        listen: (handler) => onDesktopEvent<unknown>('open-design', (payload) => {
          if (!cancelled) handler(payload);
        }),
        take: () => takePendingOpenDesign(),
        clear: (seq) => clearPendingOpenDesign(seq),
        onQueueChanged: () => tryOpenPendingRef.current(),
        setInterval: (fn, ms) => {
          const id = window.setInterval(fn, ms);
          return () => window.clearInterval(id);
        },
        addWakeListener: (fn) => {
          window.addEventListener('focus', fn);
          document.addEventListener('visibilitychange', fn);
          return () => {
            window.removeEventListener('focus', fn);
            document.removeEventListener('visibilitychange', fn);
          };
        },
        isCancelled: () => cancelled,
      })
        .then((handshake) => {
          if (cancelled) handshake.stop();
          else cleanups.push(handshake.stop);
        })
        .catch(() => undefined);
    }
    void onDesktopEvent<{ id: string }>('shortcut', (payload) => {
      if (cancelled || !payload) return;
      if (payload.id === 'open-clock') openDefaultClock();
      if (payload.id === 'screensaver') startScreensaverRef.current();
      if (payload.id === 'show-app') {
        setClock(null);
        void showMainWindow();
      }
    }).then((un) => cleanups.push(un));
    if (isDesktop()) {
      // Activity in a separate clock window resets the idle timer here.
      void onDesktopEvent('user-activity', () => {
        if (!cancelled) lastInputRef.current = Date.now();
      }).then((un) => cleanups.push(un));
    }
    return () => {
      cancelled = true;
      cleanups.forEach((fn) => fn());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Retry a queued "open in Studio" request once the design store is ready and has the design.
  useEffect(() => {
    if (app.ready) tryOpenPendingRef.current();
  }, [app.ready, app.designs]);

  // Windows file association handshake for .fsc files: live event first, then the startup slot.
  useEffect(() => {
    if (!isDesktop() || isClockWindowUrl) return;
    let cancelled = false;
    let stop = () => undefined as void;
    void startPendingFscHandshake({
      queue: fscQueueRef.current,
      listen: (handler) => onDesktopEvent<unknown>('open-fsc', (payload) => {
        if (!cancelled) handler(payload);
      }),
      take: () => takePendingFscFile(),
      clear: (seq) => clearPendingFscFile(seq),
      onQueueChanged: () => tryFscPendingRef.current(),
      setInterval: (fn, ms) => {
        const id = window.setInterval(fn, ms);
        return () => window.clearInterval(id);
      },
      addWakeListener: (fn) => {
        window.addEventListener('focus', fn);
        document.addEventListener('visibilitychange', fn);
        return () => {
          window.removeEventListener('focus', fn);
          document.removeEventListener('visibilitychange', fn);
        };
      },
      isCancelled: () => cancelled,
    })
      .then((handshake) => {
        if (cancelled) handshake.stop();
        else stop = handshake.stop;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  // A .fsc path waits until the library store is ready, then lands on the install confirm.
  useEffect(() => {
    if (app.ready) tryFscPendingRef.current();
  }, [app.ready]);

  /* ---------------- Navigation ---------------- */
  const dirtyDraft = () => {
    const st = editorStore.state;
    return !!(st.design && st.dirty && env === 'studio');
  };

  const requestEnv = (next: Env, onAccepted?: () => void) => {
    if (next === env && !clock) {
      onAccepted?.();
      return;
    }
    const run = () => {
      onAccepted?.();
      if (next === 'studio' && !editorStore.state.design) {
        const d = appStore.getDesign(appStore.state.settings.defaultDesignId) ?? appStore.state.designs[0];
        if (d) editorStore.open(d);
      }
      setClock(null);
      leaveBrowserFullscreen();
      setEnv(next);
    };
    if (dirtyDraft()) setPending({ label: 'Switch view', run });
    else run();
  };
  requestEnvRef.current = requestEnv;
  tryFscPendingRef.current = () => {
    if (!app.ready) return;
    if (!fscQueueRef.current.peek()) return;
    requestEnvRef.current('library', () => {
      const request = fscQueueRef.current.take();
      if (request) setIncomingFsc({ ...request, key: Date.now() + Math.random() });
    });
  };

  /* ---------------- Cross-page navigation requests ---------------- */
  useEffect(() => {
    const handler = createAppSettingsNavigationListener((requested) => {
      // When Settings is already mounted, its own listener switches section.
      // Do not recreate a handoff that it just consumed.
      if (env === 'settings' && !clock) return;
      // Remember the section only when the navigation is accepted; cancelling
      // the dirty-draft prompt must not leave a stale section for later.
      requestEnv('settings', () => rememberSettingsSection(requested));
    });
    document.addEventListener('fsc:navigate', handler);
    return () => document.removeEventListener('fsc:navigate', handler);
  });

  /* ---------------- Clock helpers ---------------- */
  function openClockInternal(design: Design, monitorId: number | null) {
    prevEnv.current = env;
    const cur = appStore.state.settings;
    const targetMonitor = monitorId !== null
      ? monitors.find((m) => m.id === monitorId)
      : (isDesktop() ? assignedMonitorFor(monitors, cur.monitors.assignments, design.id) : undefined)
        ?? monitors.find((m) => m.isPrimary) ?? monitors[0];
    // A playlist or an active day/night schedule takes over the display, so Present, Test and Open clock all follow it.
    let effective = design;
    const displayKey = targetMonitor ? careDisplayKey(targetMonitor, Math.max(1, monitors.length)) : 'primary';
    const activePlaylistId = targetMonitor ? playlistForMonitor(cur.monitors.playlists, targetMonitor) : null;
    if (targetMonitor) {
      const chosenId = effectiveDesignForMonitor({
        monitor: targetMonitor,
        totalMonitors: monitors.length,
        schedules: cur.monitors.dayNight,
        assignments: cur.monitors.assignments,
        defaultDesignId: cur.defaultDesignId,
        requestedDesignId: design.id,
        now: Date.now(),
        designExists: (id) => !!appStore.getDesign(id),
        playlists: cur.monitors.playlists,
        playlistList: appStore.state.playlists,
      });
      const chosen = chosenId ? appStore.getDesign(chosenId) : null;
      if (chosen) effective = chosen;
    }
    if (isDesktop()) {
      const monitorOverride = targetMonitor
        ? cur.monitors.overrides?.[monitorKey(targetMonitor)] ?? cur.monitors.overrides?.[String(targetMonitor.id)]
        : monitorId !== null ? cur.monitors.overrides?.[String(monitorId)] : undefined;
      // Make sure the desktop window shows what the user sees (persist drafts first).
      let designId = effective.id;
      const stored = appStore.getDesign(effective.id);
      if (!stored || JSON.stringify(stored) !== JSON.stringify(effective)) {
        const saved = appStore.saveDesign(effective, { asNew: !stored || stored.origin === 'builtin', silent: true });
        if (saved) {
          designId = saved.id;
          if (editorStore.state.design && editorStore.state.sourceId === effective.id && editorStore.state.dirty) editorStore.markSaved(saved);
        }
      }
      const targetId = targetMonitor ? targetMonitor.id : monitorId;
      windowScheduleGenRef.current += 1;
      void openClockWindow(designId, targetId, targetId !== null ? `monitor-${targetId}` : null, monitorOverride?.clockTheme ?? 'auto', monitorOverride?.alwaysOnTop ?? false).then((label) => {
        if (!label) {
          // Desktop shell refused (or window creation failed): fall back to an in-window clock.
          setClock({ design: JSON.parse(JSON.stringify(effective)), sourceId: effective.id, playlistId: activePlaylistId, monitorId: targetId, desktopWindow: false, monitorKey: displayKey });
        } else {
          toast({ title: 'Clock opened', body: targetId !== null ? `Fullscreen clock started on ${monitors.find((m) => m.id === targetId)?.name ?? `display ${targetId + 1}`}. Esc closes it.` : 'Fullscreen clock started. Esc closes it.', tone: 'success' });
        }
      });
      return;
    }
    // Browser: ask for native fullscreen inside the click gesture so it succeeds.
    try {
      if (!isClockWindowUrl && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        void document.documentElement.requestFullscreen().catch(() => undefined);
      }
    } catch {
      /* ignore */
    }
    setClock({ design: JSON.parse(JSON.stringify(effective)), sourceId: effective.id, playlistId: activePlaylistId, monitorId, desktopWindow: false, monitorKey: displayKey });
  }

  /** Idle timer or hotkey: show the fullscreen screensaver on every real display, or in this window. */
  function startScreensaver() {
    // A second press or any input while windows are opening cancels the pending launch.
    if (saverStartingRef.current) {
      saverGenRef.current += 1;
      saverStartingRef.current = false;
      lastInputRef.current = Date.now();
      return;
    }
    // Pressing the hotkey while the screensaver is already showing turns it off (never re-opens it).
    if (screenSaverOnRef.current) {
      setScreenSaverOn(false);
      lastInputRef.current = Date.now();
      return;
    }
    const s = appStore.state.settings;
    const defaultDesignId = s.defaultDesignId ?? appStore.state.designs[0]?.id ?? null;
    if (!defaultDesignId) return;
    if (isDesktop() && s.screensaver.mode === 'fullscreen') {
      saverStartingRef.current = true;
      const gen = ++saverGenRef.current;
      const closeAll = async (labels: string[]) => {
        for (const label of labels) await closeClockWindow(label);
      };
      void (async () => {
        try {
          if (saverLabelsRef.current.length > 0) {
            const labels = [...saverLabelsRef.current];
            saverLabelsRef.current = [];
            lastInputRef.current = Date.now();
            await closeAll(labels);
            return;
          }
          const ms = await listMonitors();
          if (saverGenRef.current !== gen) return;
          if (ms.length > 0) setMonitors(ms);
          const existing = [...saverLabelsRef.current];
          saverLabelsRef.current = [];
          await closeAll(existing);
          if (saverGenRef.current !== gen) return;
          const targets = screensaverMonitorTargets(ms, s.monitors.assignments, defaultDesignId);
          const scheduledTargets = applyScheduleToScreensaverTargets(targets, ms, s, Date.now(), (id) => !!appStore.getDesign(id), appStore.state.playlists);
          const opened: string[] = [];
          let failed = false;
          for (const t of scheduledTargets) {
            if (saverGenRef.current !== gen) {
              await closeAll(opened);
              return;
            }
            const ov = s.monitors.overrides?.[String(t.monitorId)];
            windowScheduleGenRef.current += 1;
            const label = await openClockWindow(t.designId, t.monitorId, `monitor-${t.monitorId}`, ov?.clockTheme ?? 'auto', ov?.alwaysOnTop ?? true, true);
            if (saverGenRef.current !== gen) {
              if (label) await closeClockWindow(label);
              await closeAll(opened);
              return;
            }
            if (label) opened.push(label);
            else failed = true;
          }
          if (saverGenRef.current !== gen) {
            await closeAll(opened);
            return;
          }
          // A partial launch must not leave only some displays covered: close them and use the fallback overlay.
          if (failed || opened.length === 0) {
            await closeAll(opened);
            saverLabelsRef.current = [];
            setScreenSaverOn(true);
          } else {
            saverLabelsRef.current = opened;
          }
        } catch {
          if (saverGenRef.current === gen) setScreenSaverOn(true);
        } finally {
          if (saverGenRef.current === gen) saverStartingRef.current = false;
        }
      })();
      return;
    }
    setScreenSaverOn(true);
  }
  startScreensaverRef.current = startScreensaver;

  const openDefaultClock = () => {
    const d = appStore.getDesign(appStore.state.settings.defaultDesignId) ?? appStore.state.designs[0];
    if (!d) return;
    let monitorId: number | null = null;
    if (isDesktop()) {
      const hit = assignedMonitorFor(monitors, appStore.state.settings.monitors.assignments, d.id);
      if (hit) monitorId = hit.id;
    }
    openClockInternal(d, monitorId);
  };

  const exitClock = useCallback(() => {
    setClock(null);
    if (isClockWindowUrl) {
      if (!isDesktop()) window.location.href = window.location.pathname;
      return;
    }
    setEnv(prevEnv.current);
  }, []);

  const openDesignGuarded = (id: string | undefined): boolean => {
    if (!id) return false;
    const d = appStore.getDesign(id);
    if (!d) return false;
    const showStudio = () => {
      setClock(null);
      leaveBrowserFullscreen();
      setEnv('studio');
    };
    const outcome = guardOpenDesign(editorStore.state, d.id, d, {
      open: (design) => {
        editorStore.open(design);
        showStudio();
      },
      // keep-draft: the unsaved draft of this design is already the target; do not replace it.
      keepDraft: showStudio,
      confirm: (design, openAfterConfirm) => {
        setPending({ label: `Open “${design.name}”`, run: openAfterConfirm });
      },
    });
    return outcome !== 'confirm';
  };
  openDesignRef.current = openDesignGuarded;
  openRefArmed.current = true;
  tryOpenPendingRef.current = () => {
    if (!openRefArmed.current) return;
    const request = takeReadyOpenDesign(pendingQueueRef.current, (designId) => !!appStore.getDesign(designId));
    if (!request) return;
    openDesignGuarded(request.designId);
  };

  const runPaletteItem = (item: PaletteItem) => {
    setPaletteRecents(rememberPaletteId(item.id));
    const saveDraft = (asNew: boolean) => {
      const d = editorStore.state.design;
      if (!d) return;
      if (!d.name.trim()) {
        toast({ title: 'Give your design a name first', tone: 'warn' });
        return;
      }
      const saved = appStore.saveDesign(d, { asNew });
      if (saved) editorStore.markSaved(saved);
    };
    switch (item.command) {
      case 'page': {
        const target = item.arg as Env | undefined;
        if (target) requestEnv(target);
        break;
      }
      case 'open-design':
        if (item.arg) openDesignGuarded(item.arg);
        break;
      case 'settings-section':
        if (item.arg) goToSettings(item.arg);
        break;
      case 'enter-clock': {
        const d = editorStore.state.design;
        if (env === 'studio' && d) openClockInternal(d, null);
        else openDefaultClock();
        break;
      }
      case 'new-design': {
        const d = appStore.createBlankDesign('Untitled Design');
        if (d) openDesignGuarded(d.id);
        break;
      }
      case 'save':
        saveDraft(false);
        break;
      case 'save-as':
        saveDraft(true);
        break;
      case 'export':
        requestEnv('library', () => {
          window.setTimeout(() => window.dispatchEvent(new Event('fsc:library-open-export')), 0);
        });
        break;
      case 'import':
        requestEnv('library', () => {
          window.setTimeout(() => window.dispatchEvent(new Event('fsc:library-open-import')), 0);
        });
        break;
      case 'backup':
        void appStore.createBackup('manual');
        break;
      case 'restore':
        goToSettings('storage');
        window.setTimeout(() => window.dispatchEvent(new Event('fsc:focus-backups')), 100);
        break;
      case 'shortcuts':
        setShortcutsOpen(true);
        break;
      case 'help':
        setHelpOpen(true);
        break;
      default:
        break;
    }
  };

  /* ---------------- Render ---------------- */
  const activeDesign = useMemo(() => app.designs.find((d) => d.id === app.settings.defaultDesignId) ?? app.designs[0], [app.designs, app.settings.defaultDesignId]);

  const screenSaverMonitor = monitors.find((m) => m.isPrimary) ?? monitors[0];
  const screenSaverPlaylistId = screenSaverMonitor ? playlistForMonitor(app.settings.monitors.playlists, screenSaverMonitor) : null;
  const screenSaverDesignId = scheduledDesignForScreensaver(monitors, app.settings, minuteNow, (id) => !!appStore.getDesign(id), app.playlists);
  const screenSaverDesign = appStore.getDesign(screenSaverDesignId)
    ?? appStore.getDesign(app.settings.defaultDesignId)
    ?? appStore.state.designs[0];
  const displayFallback = app.settings.monitors.fallbackNotice && app.settings.monitors.fallbackNotice.id !== (app.settings.monitors.fallbackAck ?? null)
    ? app.settings.monitors.fallbackNotice
    : null;
  const acceptDisplayFallback = () => {
    const cur = appStore.state.settings;
    appStore.updateSettings({ monitors: keepFallbackSetup(monitors, cur.monitors) });
  };

  if (!app.ready) {
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'var(--text-3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 600 }}>
          <Icon name="clock" size={18} /> Loading Fullscreen Clock…
        </div>
      </div>
    );
  }

  if (isClockWindowUrl) {
    if (!clock) {
      return (
        <div className="clock-mode" style={{ display: 'grid', placeItems: 'center' }}>
          <div className="clock-fallback">Design not found. Close this window and choose a design from the library.</div>
        </div>
      );
    }
    return (
      <Suspense fallback={<div className="clock-mode" style={{ display: 'grid', placeItems: 'center' }}><div className="clock-fallback">Loading clock…</div></div>}>
        <ClockMode
          design={clock.design}
          playlistId={clock.playlistId ?? null}
          settings={app.settings}
          desktopWindow={clock.desktopWindow}
          scheduledTheme={clockWindowTheme}
          monitorName={clock.monitorName}
          monitorKey={clock.monitorKey ?? null}
          monitorId={clock.monitorId}
          onExit={exitClock}
          onOpenEditor={
            clock.desktopWindow
              ? async (id) => {
                  const label = await import('@tauri-apps/api/window').then((m) => m.getCurrentWindow().label).catch(() => null);
                  // Ask the main window to open this design in Studio. Close this
                  // clock window only after the request was accepted.
                  const asked = await openInStudio(id);
                  if (!asked) {
                    await showMainWindow();
                    return;
                  }
                  if (label) await closeClockWindow(label);
                }
              : undefined
          }
        />
      </Suspense>
    );
  }

  const studioAvailable = !!editorStore.state.design;

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <div className={`app ${sidebarCollapsed ? 'is-nav-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <div className="brand">
            <div className="brand-mark"><Icon name="clock" size={20} /></div>
            <div className="brand-text">
              <span className="brand-name">Fullscreen Clock</span>
              <span className="brand-sub">Clock design studio</span>
            </div>
          </div>
          <button
            type="button"
            className="nav-collapse"
            onClick={toggleSidebar}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
            title={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
          >
            <Icon name="chevronRight" size={16} />
          </button>
        </div>
        <nav className="nav" aria-label="Main">
          <div className="nav-label">Workspace</div>
          <button type="button" className={`nav-item ${env === 'library' && !clock ? 'is-active' : ''}`} onClick={() => requestEnv('library')} title="Design Library" aria-label="Design Library">
            <Icon name="library" size={17} /> <span>Library</span>
          </button>
          <button type="button" className={`nav-item ${env === 'studio' && !clock ? 'is-active' : ''}`} onClick={() => (studioAvailable ? requestEnv('studio') : openDesignGuarded(appStore.state.settings.defaultDesignId ?? appStore.state.designs[0]?.id))} title="Design Studio" aria-label="Design Studio">
            <Icon name="studio" size={17} /> <span>Design Studio</span>
          </button>
          <button type="button" className={`nav-item ${env === 'utilities' && !clock ? 'is-active' : ''}`} onClick={() => requestEnv('utilities')} title="Utilities" aria-label="Utilities">
            <Icon name="timer" size={17} /> <span>Utilities</span>
          </button>
          <button type="button" className={`nav-item ${env === 'marketplace' && !clock ? 'is-active' : ''}`} onClick={() => requestEnv('marketplace')} title="Marketplace" aria-label="Marketplace">
            <Icon name="grid" size={17} /> <span>Marketplace</span>
          </button>
          <div className="nav-label" style={{ marginTop: '0.6rem' }}>App</div>
          <button type="button" className={`nav-item ${env === 'settings' && !clock ? 'is-active' : ''}`} onClick={() => requestEnv('settings')} title="Settings" aria-label="Settings">
            <Icon name="settings" size={17} /> <span>Settings</span>
          </button>
        </nav>
        <div className="sidebar-foot">
          <div className="storage-chip" title="Everything is stored on this device. No account, no cloud.">
            <span className="dot" />
            <span>Local-first · saved on this device</span>
          </div>
          <div className="theme-switch" role="group" aria-label="App theme">
            <button type="button" title="Dark" className={app.settings.theme === 'dark' ? 'is-active' : ''} onClick={() => appStore.updateSettings({ theme: 'dark' })} aria-pressed={app.settings.theme === 'dark'}>
              <Icon name="moon" size={14} /> <span>Dark</span>
            </button>
            <button type="button" title="Light" className={app.settings.theme === 'light' ? 'is-active' : ''} onClick={() => appStore.updateSettings({ theme: 'light' })} aria-pressed={app.settings.theme === 'light'}>
              <Icon name="sun" size={14} /> <span>Light</span>
            </button>
          </div>
        </div>
      </aside>

      <main className="main" id="main-content" tabIndex={-1}>
        <header className="app-topbar" aria-label="Quick access">
          <button
            type="button"
            className="topbar-search"
            onClick={() => setPaletteOpen(true)}
            aria-label="Search designs, pages and actions (Ctrl+K)"
            title="Search designs, pages and actions (Ctrl+K)"
          >
            <Icon name="search" size={15} />
            <span className="topbar-search-text">Search designs, pages and actions…</span>
            <span className="kbd topbar-kbd">Ctrl K</span>
          </button>
          <div className="topbar-actions">
            <button
              type="button"
              className="topbar-btn"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts (?)"
              title="Keyboard shortcuts (?)"
            >
              <Icon name="keyboard" size={16} />
              <span>Shortcuts</span>
            </button>
            <button
              type="button"
              className="topbar-btn"
              onClick={() => setHelpOpen(true)}
              aria-label="In-app help (F1)"
              title="In-app help (F1)"
            >
              <Icon name="help" size={16} />
              <span>Help</span>
            </button>
          </div>
        </header>
        {displayFallback ? (
          <div className="display-fallback-bar" role="status">
            <Icon name="warning" size={15} />
            <span className="display-fallback-text">{displayFallback.message}</span>
            <Button size="sm" variant="primary" onClick={acceptDisplayFallback}>Keep this</Button>
          </div>
        ) : null}
        {env === 'library' && !clock ? (
          <Library
            monitors={monitors}
            incomingFsc={incomingFsc}
            onIncomingFscConsumed={(seq) => {
              if (typeof seq === 'number') void clearPendingFscFile(seq);
              setIncomingFsc((cur) => (cur && cur.seq === (seq ?? 0) ? null : cur));
            }}
            onOpenStudio={(id) => openDesignGuarded(id)}
            onPresent={(design, monitorId) => openClockInternal(design, monitorId)}
          />
        ) : null}
        <Suspense fallback={screenFallback}>
          {env === 'studio' && !clock ? (
            <DesignStudio
              onPresent={(design) => openClockInternal(design, null)}
              onExit={() => requestEnv('library')}
            />
          ) : null}
          {env === 'utilities' && !clock ? <Utilities /> : null}
          {env === 'marketplace' && !clock ? <Marketplace /> : null}
          {env === 'settings' && !clock ? <Settings monitors={monitors} onTestClock={(design, monitorId) => openClockInternal(design, monitorId)} /> : null}
        </Suspense>
      </main>

      {clock && !isClockWindowUrl ? (
        <Suspense fallback={null}>
          <ClockMode
            design={clock.design}
            playlistId={clock.playlistId ?? null}
            settings={app.settings}
            desktopWindow={clock.desktopWindow}
            monitorName={clock.monitorId !== null ? monitors.find((m) => m.id === clock.monitorId)?.name : undefined}
            monitorKey={clock.monitorKey ?? (monitors.find((m) => (clock.monitorId !== null ? m.id === clock.monitorId : m.isPrimary)) ? careDisplayKey(monitors.find((m) => (clock.monitorId !== null ? m.id === clock.monitorId : m.isPrimary))!, monitors.length) : 'primary')}
            monitorId={clock.monitorId}
            onExit={exitClock}
            onOpenEditor={(id) => openDesignGuarded(id)}
          />
        </Suspense>
      ) : null}

      <Modal
        open={!!pending}
        title="Save changes before leaving?"
        onClose={() => setPending(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                const run = pending?.run;
                setPending(null);
                run?.();
              }}
            >
              Discard changes
            </Button>
            <Button
              variant="primary"
              icon="save"
              onClick={() => {
                const d = editorStore.state.design;
                const run = pending?.run;
                setPending(null);
                if (d) {
                  if (!d.name.trim()) {
                    toast({ title: 'Give your design a name first', tone: 'warn' });
                    return;
                  }
                  const saved = appStore.saveDesign(d, { asNew: false });
                  if (!saved) return;
                  editorStore.markSaved(saved);
                }
                run?.();
              }}
            >
              Save and continue
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>
          “{editorStore.state.design?.name}” has unsaved changes. Save them before {pending?.label.toLowerCase() ?? 'leaving'}, or discard them.
        </p>
      </Modal>

      <CommandPalette
        open={paletteOpen}
        items={paletteItems}
        recentIds={paletteRecents}
        onClose={() => setPaletteOpen(false)}
        onRun={runPaletteItem}
        reducedMotion={app.settings.reducedMotion}
      />
      <ShortcutsSheet
        open={shortcutsOpen}
        shortcuts={app.settings.shortcuts}
        onClose={() => setShortcutsOpen(false)}
        onOpenHelp={() => {
          setShortcutsOpen(false);
          setHelpOpen(true);
        }}
      />
      <HelpScreen open={helpOpen} onClose={() => setHelpOpen(false)} />

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone ?? 'info'}`} role="status">
            <span className="toast-dot" />
            <div style={{ minWidth: 0 }}>
              <div className="toast-title">{t.title}</div>
              {t.body ? <div className="toast-body">{t.body}</div> : null}
            </div>
            <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}>
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
      </div>
      {screenSaverOn ? (
        <ScreensaverOverlay
          settings={app.settings}
          design={screenSaverDesign}
          playlistId={screenSaverPlaylistId}
          onExit={() => {
            setScreenSaverOn(false);
            lastInputRef.current = Date.now();
          }}
        />
      ) : null}
      {app.settings.performance?.showOverlay ? <PerfOverlay /> : null}
    </>
  );

  // Unused guard so `activeDesign` remains available for future default-clock affordances.
  void activeDesign;
  void openDesignInStudio;
  void editor;
}

export default App;
