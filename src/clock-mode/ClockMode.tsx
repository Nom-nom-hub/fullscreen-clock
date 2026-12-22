import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StageSurface } from '../clock/Stage';
import { resolveClockTheme, type ClockTheme } from '../clock/palette';
import { Icon } from '../components/ui';
import type { Design, Settings } from '../schema/types';
import { utilities, useUtilities } from '../services/timers';
import { closeClockWindow, isDesktop } from '../services/desktop';

interface Props {
  design: Design;
  settings: Settings;
  /** True when running inside a Tauri clock window created by the desktop shell. */
  desktopWindow?: boolean;
  monitorName?: string;
  onExit: () => void;
  onOpenEditor?: (designId: string) => void;
}

export function ClockMode({ design, settings, desktopWindow = false, monitorName, onExit, onOpenEditor }: Props) {
  const fs = settings.fullscreen;
  const [idle, setIdle] = useState(false);
  const [dim, setDim] = useState(0);
  // Clock tone for this session: follows Settings until the user flips it from the clock controls.
  const [themeOverride, setThemeOverride] = useState<ClockTheme | null>(null);
  const clockTheme: ClockTheme = themeOverride ?? resolveClockTheme(settings);
  const nextTheme: ClockTheme = clockTheme === 'dark' ? 'light' : 'dark';
  const idleTimer = useRef<number | null>(null);
  const dimTimer = useRef<number | null>(null);
  const exiting = useRef(false);
  const utils = useUtilities();
  const nowRef = useRef(Date.now());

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

  const wake = useCallback(() => {
    setIdle(false);
    setDim(0);
    nowRef.current = Date.now();
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), Math.max(0.5, fs.cursorHideDelay || 3) * 1000);
    if (dimTimer.current) window.clearTimeout(dimTimer.current);
    if (fs.dimAfter > 0 && fs.dimming > 0) {
      dimTimer.current = window.setTimeout(() => setDim(fs.dimming), fs.dimAfter * 60000);
    }
  }, [fs.cursorHideDelay, fs.dimAfter, fs.dimming]);

  useEffect(() => {
    wake();
    const onMove = () => wake();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const action = settings.fullscreen.escapeAction;
        if (action === 'editor' && onOpenEditor) {
          if (desktopWindow || isDesktop()) void closeClockWindow().finally(() => onOpenEditor(design.id));
          else {
            if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
            onOpenEditor(design.id);
          }
        } else exit();
        return;
      }
      wake();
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
    };
  }, [wake, exit, settings.fullscreen.escapeAction, onOpenEditor, design.id, desktopWindow]);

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

  return (
    <div className={`clock-mode ${idle && fs.cursorHide ? 'is-idle' : ''}`} data-clock-mode>
      <StageSurface design={design} settings={settings} mode="safe" theme={clockTheme} />
      <div className="clock-mode-dim" style={{ opacity: dim }} />
      <div className="clock-hud">
        <div className="clock-hud-top">
          <span className="clock-hud-pill">
            <Icon name="clock" size={14} />
            {design.name}
            {monitorName ? <span style={{ opacity: 0.6 }}>· {monitorName}</span> : null}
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
              <button type="button" className="clock-hud-pill" onClick={() => onOpenEditor(design.id)}>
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
