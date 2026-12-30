import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { StageSurface } from '../clock/Stage';
import { resolveClockTheme, type ClockTheme } from '../clock/palette';
import { variantCount, variantDurationMs, variantTransition } from '../clock/variants';
import { Icon } from '../components/ui';
import type { Design, Settings } from '../schema/types';
import { DEFAULT_SHORTCUTS } from '../schema/defaults';
import { utilities, useUtilities } from '../services/timers';
import { closeClockWindow, isDesktop, listClockWindows, matchesAccel, onDesktopEvent, refreshClockWindows, relayUserActivity } from '../services/desktop';
import { startResumeWatcher } from '../services/resume';
import { PerfOverlay } from '../components/PerfOverlay';
import { ScreensaverOverlay } from '../components/ScreensaverOverlay';
import { usePlaylistDesign } from '../clock/usePlaylistDesign';
import { useCare } from '../clock/useCare';
import { timeService } from '../clock/time';
import { SCREEN_OFF_PEEK_MS } from '../services/alwaysOnCare';

interface Props {
  design: Design;
  /** Playlist assigned to the display. When set, the clock follows the playlist. */
  playlistId?: string | null;
  settings: Settings;
  /** True when running inside a Tauri clock window created by the desktop shell. */
  desktopWindow?: boolean;
  /** Tone from the window URL or a day/night switch. 'auto' follows Settings. */
  scheduledTheme?: 'auto' | 'dark' | 'light';
  monitorName?: string;
  /** Stable display key matching always-on care schedules ('primary' on one display). */
  monitorKey?: string | null;
  monitorId?: number | null;
  onExit: () => void;
  /** Returns false when the app deferred the switch (for example to ask about unsaved changes). */
  onOpenEditor?: (designId: string) => boolean | void | Promise<boolean | void>;
}

export function ClockMode({ design: designProp, playlistId = null, settings, desktopWindow = false, scheduledTheme = 'auto', monitorName, monitorKey = null, monitorId = null, onExit, onOpenEditor }: Props) {
  const playlistState = usePlaylistDesign(playlistId, designProp, true);
  const design = playlistState.design;
  const stepDesign = playlistState.step;
  const playlistName = playlistState.playlistName;
  const care = useCare(settings, { monitorKey, monitorId });
  const careRef = useRef(care);
  careRef.current = care;
  const [offDismissed, setOffDismissed] = useState(false);
  const offDismissTimer = useRef<number | null>(null);
  const fs = settings.fullscreen;
  const launchedScreensaver = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('screensaver') === '1';
  const [idle, setIdle] = useState(false);
  const [dim, setDim] = useState(0);
  // Clock tone for this session: follows Settings until the user flips it from the clock controls.
  // A clock window opened from a saved window config carries its tone in the URL (?theme=light|dark).
  const [themeOverride, setThemeOverride] = useState<ClockTheme | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('theme');
    return raw === 'light' || raw === 'dark' ? raw : null;
  });
  // A day/night switch in a desktop window resets the tone to the window's saved tone.
  // Playlist rotation must keep the user's clock tone choice.
  useEffect(() => {
    setThemeOverride(scheduledTheme === 'auto' ? null : scheduledTheme);
  }, [scheduledTheme]);
  const clockTheme: ClockTheme = themeOverride ?? resolveClockTheme(settings);
  const nextTheme: ClockTheme = clockTheme === 'dark' ? 'light' : 'dark';
  const idleTimer = useRef<number | null>(null);
  const dimTimer = useRef<number | null>(null);
  const saverTimer = useRef<number | null>(null);
  const exiting = useRef(false);
  const lastRelayRef = useRef(0);
  // Desktop clock windows show the screensaver after the idle time too.
  // A clock window launched as the screensaver starts with it active.
  const [screenSaver, setScreenSaver] = useState(launchedScreensaver);
  const screenSaverRef = useRef(launchedScreensaver);
  screenSaverRef.current = screenSaver;
  const utils = useUtilities();
  const nowRef = useRef(Date.now());

  // Variants: when variantMode is 'rotate' the clock cycles through the base design and its variants.
  const variants = variantCount(design);
  const [variantIndex, setVariantIndex] = useState(0);
  useEffect(() => {
    setVariantIndex(0);
  }, [design.id, design.variants]);
  const rotating = design.variantMode === 'rotate' && variants > 1 && !screenSaver;
  useEffect(() => {
    if (!rotating) return;
    const ms = variantDurationMs(design, variantIndex);
    const id = window.setTimeout(() => setVariantIndex((i) => (i + 1) % variants), ms);
    return () => window.clearTimeout(id);
  }, [rotating, variantIndex, variants, design]);
  const safeIndex = variantIndex < variants ? variantIndex : 0;
  const transition = variantTransition(design, safeIndex);
  const transitionStyle = {
    position: 'absolute',
    inset: 0,
    '--transition-duration': `${transition.duration}ms`,
  } as CSSProperties;

  // Playlist cross-fade: keep the previous design underneath while the new one fades in,
  // so the switch never shows a blank frame. Both stages read the live clock service.
  const [fadeFrom, setFadeFrom] = useState<Design | null>(null);
  const shownRef = useRef<Design>(design);
  useEffect(() => {
    if (shownRef.current.id === design.id) return;
    const previous = shownRef.current;
    shownRef.current = design;
    if (settings.reducedMotion) {
      setFadeFrom(null);
      return;
    }
    setFadeFrom(previous);
    const t = window.setTimeout(() => setFadeFrom(null), 700);
    return () => window.clearTimeout(t);
  }, [design, settings.reducedMotion]);

  const exit = useCallback(() => {
    if (exiting.current) return;
    exiting.current = true;
    if (desktopWindow) {
      void import('@tauri-apps/api/window')
        .then((m) => closeClockWindow(m.getCurrentWindow().label))
        .catch(() => closeClockWindow())
        .finally(() => onExit());
      return;
    }
    if (isDesktop()) {
      void closeClockWindow().finally(() => onExit());
      return;
    }
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    }
    onExit();
  }, [desktopWindow, onExit]);

  // A screensaver window closes every sibling saver window, so input on one display
  // never leaves another display covered by the screensaver.
  const exitSaver = useCallback(() => {
    if (!desktopWindow || !launchedScreensaver) {
      exit();
      return;
    }
    void (async () => {
      try {
        if (isDesktop()) {
          const windows = await listClockWindows();
          await Promise.all(windows.filter((w) => w.screensaver).map((w) => closeClockWindow(w.label)));
        }
      } catch {
        /* still exit this window below */
      }
      exit();
    })();
  }, [desktopWindow, launchedScreensaver, exit]);

  // Opening the editor leaves clock mode on purpose. The app shell decides what happens;
  // a desktop clock window is asked to open Studio before it closes its own window.
  const openEditor = useCallback(() => {
    if (!onOpenEditor) return;
    const result = onOpenEditor(design.id);
    if (desktopWindow) {
      // The app shell sends the request to the main window, then closes this clock window.
      void Promise.resolve(result);
      return;
    }
    const finish = (left: boolean | void) => {
      if (left === false) return; // The app asked for confirmation; keep the clock usable.
      exiting.current = true;
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        document.exitFullscreen().catch(() => undefined);
      }
    };
    if (result && typeof (result as Promise<boolean | void>).then === 'function') {
      void (result as Promise<boolean | void>).then(finish);
    } else {
      finish(result as boolean | void);
    }
  }, [desktopWindow, onOpenEditor, design.id]);

  const wake = useCallback((byUser = false) => {
    // Use of a separate clock window counts as activity for the main window's idle timer.
    if (desktopWindow && isDesktop()) {
      const now = Date.now();
      if (now - lastRelayRef.current >= 2000) {
        lastRelayRef.current = now;
        void relayUserActivity();
      }
    }
    // During screen off hours, real input shows the clock for a minute so it never traps the user.
    const careNow = careRef.current;
    if (careNow.screenOffActive && byUser) {
      setOffDismissed(true);
      if (offDismissTimer.current) window.clearTimeout(offDismissTimer.current);
      offDismissTimer.current = window.setTimeout(() => {
        offDismissTimer.current = null;
        setOffDismissed(false);
      }, SCREEN_OFF_PEEK_MS);
    } else if (!careNow.screenOffActive) {
      setOffDismissed(false);
    }
    setIdle(false);
    setDim(0);
    setScreenSaver(false);
    nowRef.current = Date.now();
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), Math.max(0.5, fs.cursorHideDelay || 3) * 1000);
    if (dimTimer.current) window.clearTimeout(dimTimer.current);
    if (fs.dimAfter > 0 && fs.dimming > 0) {
      dimTimer.current = window.setTimeout(() => setDim(fs.dimming), fs.dimAfter * 60000);
    }
    if (saverTimer.current) window.clearTimeout(saverTimer.current);
    const saver = settings.screensaver;
    // In desktop fullscreen mode the main window opens dedicated saver windows, so
    // ordinary clock windows must not run a competing screensaver timer.
    const ownSaver = saver?.enabled && !(isDesktop() && desktopWindow && saver.mode === 'fullscreen');
    if (ownSaver && saver) {
      saverTimer.current = window.setTimeout(() => setScreenSaver(true), Math.max(0.1, saver.idleMinutes || 10) * 60000);
    }
  }, [fs.cursorHideDelay, fs.dimAfter, fs.dimming, settings.screensaver, desktopWindow]);

  // Leaving screen off hours clears the temporary peek timer immediately.
  useEffect(() => {
    if (!care.screenOffActive) {
      setOffDismissed(false);
      if (offDismissTimer.current) {
        window.clearTimeout(offDismissTimer.current);
        offDismissTimer.current = null;
      }
    }
  }, [care.screenOffActive]);

  useEffect(() => {
    if (!launchedScreensaver) wake();
    const onMove = () => {
      if (screenSaverRef.current && launchedScreensaver) {
        exitSaver();
        return;
      }
      wake(true);
    };
    const onKey = (e: KeyboardEvent) => {
      // While the screensaver is up, the first key closes the screensaver only (Esc never exits the clock then).
      if (screenSaverRef.current) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
        }
        if (launchedScreensaver) exitSaver();
        else wake(true);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const action = settings.fullscreen.escapeAction;
        if (action === 'editor' && onOpenEditor) openEditor();
        else exit();
        return;
      }
      const accel = (id: string) => settings.shortcuts.find((s) => s.id === id)?.accel ?? DEFAULT_SHORTCUTS.find((s) => s.id === id)?.accel ?? '';
      if (matchesAccel(e, accel('next-design'))) {
        e.preventDefault();
        stepDesign(1);
        wake(true);
        return;
      }
      if (matchesAccel(e, accel('prev-design'))) {
        e.preventDefault();
        stepDesign(-1);
        wake(true);
        return;
      }
      wake(true);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('pointerdown', onMove);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('pointerdown', onMove);
      window.removeEventListener('keydown', onKey, true);
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      if (dimTimer.current) window.clearTimeout(dimTimer.current);
      if (saverTimer.current) window.clearTimeout(saverTimer.current);
      if (offDismissTimer.current) window.clearTimeout(offDismissTimer.current);
      offDismissTimer.current = null;
    };
  }, [wake, exit, exitSaver, openEditor, settings.fullscreen.escapeAction, settings.shortcuts, onOpenEditor, design.id, desktopWindow, launchedScreensaver, stepDesign]);

  // Sleep / resume: show the right time and care state at once, restart idle and dim timers cleanly;
  // desktop clock windows also re-check their display geometry and fullscreen state through the shell.
  useEffect(() => {
    const onResumeEvent = () => {
      timeService.resync();
      if (offDismissTimer.current) {
        window.clearTimeout(offDismissTimer.current);
        offDismissTimer.current = null;
      }
      setOffDismissed(false);
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('fsc:resume'));
      // A launched screensaver stays up until the user gives input; waking would drop its overlay.
      if (!launchedScreensaver) wake();
      if (isDesktop()) void refreshClockWindows();
    };
    const stop = startResumeWatcher(onResumeEvent);
    let cleanups: (() => void)[] = [];
    let cancelled = false;
    if (isDesktop()) {
      void onDesktopEvent('system-resume', () => {
        if (cancelled) return;
        onResumeEvent();
      }).then((un) => cleanups.push(un));
    }
    return () => {
      cancelled = true;
      stop();
      cleanups.forEach((fn) => fn());
      cleanups = [];
    };
  }, [wake, launchedScreensaver]);

  // Browser fullscreen: leaving it with Esc should also leave clock mode.
  useEffect(() => {
    if (desktopWindow || isDesktop()) return;
    const onFsChange = () => {
      if (!document.fullscreenElement && !exiting.current) onExit();
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [desktopWindow, onExit]);

  const utilityTypes = useMemo(() => {
    const set = new Set<string>();
    design.elements.forEach((e) => {
      if (e.visible && (e.type === 'stopwatch' || e.type === 'countdown' || e.type === 'pomodoro')) set.add(e.type);
    });
    return set;
  }, [design.elements]);

  const shiftStyle: CSSProperties = {
    inset: care.pixelShiftActive ? -(settings.care.pixelShift.amount + 4) : 0,
    transform: `translate3d(${care.pixelShift.x}px, ${care.pixelShift.y}px, 0)`,
    transition: settings.reducedMotion ? 'none' : 'transform 1.4s ease-in-out',
  };
  const careOff = care.screenOffActive && !offDismissed;

  return (
    <div className={`clock-mode ${idle && fs.cursorHide ? 'is-idle' : ''} ${screenSaver ? 'is-screensaver' : ''}`} data-clock-mode>
      <div className="clock-mode-shift" style={shiftStyle} data-pixel-shift={care.pixelShiftActive ? `${care.pixelShift.x},${care.pixelShift.y}` : 'off'}>
        {fadeFrom ? (
          <div className="clock-mode-stage clock-mode-stage-under" key={`from:${fadeFrom.id}`} aria-hidden="true">
            <StageSurface design={fadeFrom} settings={settings} mode="safe" theme={clockTheme} />
          </div>
        ) : null}
        <div
          className="clock-mode-stage"
          key={`${design.id}:${safeIndex}`}
          data-transition={fadeFrom ? 'crossfade' : transition.type}
          style={fadeFrom ? ({ ...transitionStyle, '--transition-duration': '650ms' } as CSSProperties) : transitionStyle}
        >
          <StageSurface design={design} settings={settings} mode="safe" theme={clockTheme} variantIndex={safeIndex} />
        </div>
      </div>
      <div className="clock-mode-dim" style={{ opacity: dim }} />
      {settings.performance?.showOnClocks ? <PerfOverlay onClock /> : null}
      {screenSaver && (settings.screensaver?.enabled || launchedScreensaver) ? (
        <ScreensaverOverlay
          settings={settings}
          design={design}
          fullscreen={launchedScreensaver}
          onExit={launchedScreensaver ? exitSaver : () => wake()}
        />
      ) : null}
      {/* Night dimming layers sit above the design and (when active) above the screensaver, below the HUD. */}
      <div className={`care-layers ${screenSaver ? 'is-over-saver' : ''}`} aria-hidden="true" style={{ zIndex: screenSaver ? 9550 : 22 }} data-care-dim={care.dimOpacity} data-care-warm={care.warmthOpacity}>
        <div className="care-warm" style={{ opacity: care.warmthOpacity }} />
        <div className="care-dim" style={{ opacity: care.dimOpacity }} />
      </div>
      {careOff ? (
        <div
          className="care-off-veil"
          role="status"
          aria-live="polite"
          aria-label="Screen off hours. Move the mouse or press any key to show the clock. Press Esc to exit."
          data-care-off
        >
          <span className="sr-only">Screen off hours. Move the mouse or press any key to show the clock. Press Esc to exit.</span>
        </div>
      ) : null}
      {care.screenOffActive && offDismissed && !screenSaver ? (
        <div className="care-off-note" role="status">
          <Icon name="moon" size={13} /> Screen off hours · shows the clock until you stop · Esc exits
        </div>
      ) : null}
      <div className="clock-hud">
        <div className="clock-hud-top">
          <span className="clock-hud-pill">
            <Icon name="clock" size={14} />
            {design.name}
            {playlistName ? <span style={{ opacity: 0.6 }}>· {playlistName}</span> : null}
            {monitorName ? <span style={{ opacity: 0.6 }}>· {monitorName}</span> : null}
            {care.screenOffActive ? <span style={{ opacity: 0.6 }}>· Screen off hours</span> : care.dimLevel > 0 ? <span style={{ opacity: 0.6 }}>· Night dimming</span> : null}
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="clock-hud-pill"
              onClick={() => setThemeOverride(nextTheme)}
              aria-label={nextTheme === 'light' ? 'Switch clock to light' : 'Switch clock to dark'}
              title={nextTheme === 'light' ? 'Light clock' : 'Dark clock'}
            >
              <Icon name={nextTheme === 'light' ? 'sun' : 'moon'} size={14} />
              {nextTheme === 'light' ? 'Light clock' : 'Dark clock'}
            </button>
            {onOpenEditor ? (
              <button type="button" className="clock-hud-pill" onClick={openEditor}>
                <Icon name="studio" size={14} /> Edit in Studio
              </button>
            ) : null}
            <button type="button" className="clock-hud-pill" onClick={exit}>
              <Icon name="close" size={14} /> Exit
            </button>
          </div>
        </div>
        {utilityTypes.size > 0 ? (
          <div className="clock-hud-controls">
            {utilityTypes.has('stopwatch') ? (
              <div className="clock-hud-pill clock-controls">
                <span className="clock-controls-label">Stopwatch</span>
                <button type="button" onClick={() => utilities.swToggle()} aria-label={utils.stopwatch.running ? 'Pause stopwatch' : 'Start stopwatch'}>
                  <Icon name={utils.stopwatch.running ? 'pause' : 'play'} size={13} filled={!utils.stopwatch.running} />
                </button>
                <button type="button" onClick={() => utilities.swLap()} disabled={!utils.stopwatch.running} aria-label="Lap"><Icon name="plus" size={13} /></button>
                <button type="button" onClick={() => utilities.swReset()} aria-label="Reset stopwatch"><Icon name="reset" size={13} /></button>
              </div>
            ) : null}
            {utilityTypes.has('countdown') ? (
              <div className="clock-hud-pill clock-controls">
                <span className="clock-controls-label">Countdown</span>
                <button type="button" onClick={() => utilities.cdToggle()} aria-label={utils.countdown.running ? 'Pause countdown' : 'Start countdown'}>
                  <Icon name={utils.countdown.running ? 'pause' : 'play'} size={13} filled={!utils.countdown.running} />
                </button>
                <button type="button" onClick={() => utilities.cdReset()} aria-label="Reset countdown"><Icon name="reset" size={13} /></button>
              </div>
            ) : null}
            {utilityTypes.has('pomodoro') ? (
              <div className="clock-hud-pill clock-controls">
                <span className="clock-controls-label">Pomodoro</span>
                <button type="button" onClick={() => utilities.pomoToggle()} aria-label={utils.pomodoro.running ? 'Pause pomodoro' : 'Start pomodoro'}>
                  <Icon name={utils.pomodoro.running ? 'pause' : 'play'} size={13} filled={!utils.pomodoro.running} />
                </button>
                <button type="button" onClick={() => utilities.pomoSkip()} aria-label="Skip phase"><Icon name="skip" size={13} /></button>
                <button type="button" onClick={() => utilities.pomoReset()} aria-label="Reset pomodoro"><Icon name="reset" size={13} /></button>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="clock-hud-hint">
          {settings.fullscreen.escapeAction === 'editor' && onOpenEditor ? 'Esc returns to Design Studio' : 'Press Esc to exit'} · Move the mouse to show controls · {clockTheme === 'dark' ? 'Dark clock' : 'Light clock'}
        </div>
      </div>
    </div>
  );
}
