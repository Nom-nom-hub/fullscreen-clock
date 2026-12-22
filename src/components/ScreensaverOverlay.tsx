import { useEffect, useRef } from 'react';
import type { Design, Settings } from '../schema/types';
import { StageSurface } from '../clock/Stage';
import { resolveClockTheme } from '../clock/palette';
import { bouncePosition } from '../services/screensaver';

interface Props {
  settings: Settings;
  design?: Design;
  /** Called when the screensaver must close (any input when exitOnInput is on, Esc, or the exit button). */
  onExit: () => void;
}

/**
 * Screensaver overlay: after the idle time the app shows either a slowly drifting clock
 * (so static pixels do not burn in) or a blank black screen. Any input closes it by default.
 */
export function ScreensaverOverlay({ settings, design, onExit }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const cfg = settings.screensaver;
  const blank = cfg.mode === 'blank' || !design;
  const clockTheme = resolveClockTheme(settings);

  // Drift the clock box around the screen at ~30 fps. The transform is written directly
  // to the node so React never re-renders per frame.
  useEffect(() => {
    if (blank) return;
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
  }, [blank]);

  // Exit on input. Registered on window with capture so the app behind cannot swallow it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onExit();
        return;
      }
      if (cfg.exitOnInput) {
        e.preventDefault();
        e.stopPropagation();
        onExit();
      }
    };
    const onInput = () => {
      if (cfg.exitOnInput) onExit();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousemove', onInput, true);
    window.addEventListener('pointerdown', onInput, true);
    window.addEventListener('touchstart', onInput, true);
    window.addEventListener('wheel', onInput, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousemove', onInput, true);
      window.removeEventListener('pointerdown', onInput, true);
      window.removeEventListener('touchstart', onInput, true);
      window.removeEventListener('wheel', onInput, true);
    };
  }, [onExit, cfg.exitOnInput]);

  return (
    <div className="fsc-screensaver" role="dialog" aria-modal="true" aria-label={`Screensaver (${blank ? 'blank screen' : 'clock'})`} data-screensaver>
      {blank ? (
        <div className="fsc-screensaver-blank" aria-hidden="true" />
      ) : (
        <div className="fsc-screensaver-box" ref={boxRef} style={{ width: '46vw', aspectRatio: '16 / 9' }}>
          <StageSurface design={design as Design} settings={settings} mode="contain" theme={clockTheme} />
        </div>
      )}
      {!cfg.exitOnInput ? (
        <button type="button" className="fsc-screensaver-exit" onClick={onExit} aria-label="Exit screensaver">
          Exit screensaver (Esc)
        </button>
      ) : null}
    </div>
  );
}
