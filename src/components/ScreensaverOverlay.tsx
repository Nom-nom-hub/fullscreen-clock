import { useEffect, useRef } from 'react';
import type { Design, Settings } from '../schema/types';
import { StageSurface } from '../clock/Stage';
import { resolveClockTheme } from '../clock/palette';
import { bindScreensaverExit, bouncePosition, screensaverPresentation } from '../services/screensaver';
import { usePlaylistDesign } from '../clock/usePlaylistDesign';

interface Props {
  settings: Settings;
  design?: Design;
  /** Playlist assigned to the primary display; the overlay follows it while visible. */
  playlistId?: string | null;
  /** Force the full-screen clock presentation (used by a clock window launched as the screensaver). */
  fullscreen?: boolean;
  /** Called when the screensaver must close. Any key or mouse movement always closes it. */
  onExit: () => void;
}

/**
 * Screensaver overlay: after the idle time (or the global screensaver hotkey) the app shows
 * a full-screen clock, a slowly drifting clock or a blank black screen. The cursor is hidden.
 * Any key, mouse movement, click, touch or wheel scroll closes it. There is no input lock trap.
 */
export function ScreensaverOverlay({ settings, design: designProp, playlistId, fullscreen = false, onExit }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const playlistState = usePlaylistDesign(playlistId, designProp as Design, !!playlistId && !!designProp);
  const design = playlistId ? playlistState.design : designProp;
  const cfg = settings.screensaver;
  const mode = fullscreen ? 'fullscreen' : cfg.mode;
  const presentation = screensaverPresentation(mode, !!design);
  const clockTheme = resolveClockTheme(settings);

  // Drift the clock box around the screen at ~30 fps. The transform is written directly
  // to the node so React never re-renders per frame.
  useEffect(() => {
    if (!presentation.drifting) return;
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = window.requestAnimationFrame(tick);
      if (t - last < 33) return;
      last = t;
      const el = boxRef.current;
      if (!el) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const boxW = Math.round(vw * 0.46);
      const boxH = Math.round((boxW * 9) / 16);
      const p = bouncePosition(t, vw, vh, boxW, boxH);
      el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [presentation.drifting]);

  // Exit on any input. Registered on window with capture so the app behind cannot swallow it.
  // This is intentionally unconditional: the screensaver must never trap the user.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    return bindScreensaverExit(window, onExit);
  }, [onExit]);

  const label = presentation.blank ? 'blank screen' : presentation.fullscreen ? 'full-screen clock' : 'moving clock';
  return (
    <div
      className={`fsc-screensaver ${presentation.fullscreen ? 'is-fullscreen' : ''} ${presentation.blank ? 'is-blank' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Screensaver (${label})`}
      data-screensaver
      data-screensaver-mode={presentation.mode}
    >
      {presentation.blank ? (
        <div className="fsc-screensaver-blank" aria-hidden="true" />
      ) : presentation.fullscreen ? (
        <div className="fsc-screensaver-full">
          <StageSurface design={design as Design} settings={settings} mode="safe" theme={clockTheme} />
        </div>
      ) : (
        <div className="fsc-screensaver-box" ref={boxRef} style={{ width: '46vw', aspectRatio: '16 / 9' }}>
          <StageSurface design={design as Design} settings={settings} mode="contain" theme={clockTheme} />
        </div>
      )}
      {!presentation.fullscreen ? (
        <button type="button" className="fsc-screensaver-exit" onClick={onExit} aria-label="Exit screensaver">
          Exit screensaver (Esc)
        </button>
      ) : null}
    </div>
  );
}
