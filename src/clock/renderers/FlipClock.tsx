import { memo, useEffect, useRef, useState } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { clockGroups, digitalTokens, resolveHourCycle } from '../format';
import { useTimeTick } from '../hooks';
import { getZonedParts } from '../time';

interface Props {
  el: DesignElement;
  settings: Settings;
}

interface CardVars extends React.CSSProperties {
  '--flip-card': string;
  '--flip-flap': string;
  '--flip-digit': string;
  '--flip-hinge': string;
  '--flip-h': string;
}

const FlipDigit = memo(function FlipDigit({ value, vars, width, height, fontSize, duration }: { value: string; vars: CardVars; width: number; height: number; fontSize: number; duration: number }) {
  const [prev, setPrev] = useState(value);
  const [cur, setCur] = useState(value);
  const [flip, setFlip] = useState(false);
  const timer = useRef<number | null>(null);

  // Start a flip when the digit changes. The timer lives in a ref and is not
  // cleared by this effect's own re-run (setCur changes `cur`, which re-runs
  // the effect); otherwise the flip state would never reset.
  useEffect(() => {
    if (value === cur) return;
    setPrev(cur);
    setCur(value);
    setFlip(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setFlip(false);
    }, duration);
  }, [value, cur, duration]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  // Split-flap order: during a flip the old digit is shown at the bottom until
  // the new bottom flap rises over it (second half), and the new digit is shown
  // at the top as soon as the old top flap falls away (first half).
  const baseTop = cur;
  const baseBottom = flip ? prev : cur;
  return (
    <div className="flip-card" style={{ ...vars, width, height, fontSize }}>
      <div className="flip-half flip-top">
        <span>{baseTop}</span>
      </div>
      <div className="flip-half flip-bottom">
        <span>{baseBottom}</span>
      </div>
      {flip ? (
        <>
          <div className="flip-half flip-top flip-anim-top" style={{ animationDuration: `${duration / 2}ms` }}>
            <span>{prev}</span>
          </div>
          <div className="flip-half flip-bottom flip-anim-bottom" style={{ animationDuration: `${duration / 2}ms`, animationDelay: `${duration / 2}ms` }}>
            <span>{cur}</span>
          </div>
        </>
      ) : null}
      <div className="flip-hinge" />
    </div>
  );
});

export const FlipClock = memo(function FlipClock({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const now = useTimeTick(1000);
  const parts = getZonedParts(now, cfg.timezone);
  const cycle = resolveHourCycle(cfg.hourCycle, settings.time.hourCycle);
  const t = digitalTokens(parts, cycle, { leadingZero: true });
  const showSeconds = !!cfg.showSeconds;
  const groups = clockGroups(t, showSeconds);
  const fs = el.style.fontSize;
  const cardW = fs * 0.72;
  const cardH = fs * 1.16;
  const gap = Number(cfg.gap ?? 8);
  const cardColor = cfg.cardColor || '#1c1d22';
  const flapColor = cfg.flapColor || '#26272e';
  const digitColor = cfg.digitColor || '#f5f1e8';
  const hingeColor = cfg.hingeColor || 'rgba(0,0,0,0.5)';
  const duration = 520;

  const vars: CardVars = {
    '--flip-card': cardColor,
    '--flip-flap': flapColor,
    '--flip-digit': digitColor,
    '--flip-hinge': hingeColor,
    '--flip-h': `${cardH}px`,
  };

  const labels = ['Hours', 'Minutes', 'Seconds'];

  return (
    <div className="fsc-flip" style={{ fontSize: fs * 0.12 }}>
      <div className="fsc-flip-row" style={{ gap: fs * 0.16 }}>
        {groups.map((g, gi) => (
          <div className="fsc-flip-group" key={gi} style={{ gap: fs * 0.07 }}>
            <div className="fsc-flip-cards" style={{ gap }}>
              {g.split('').map((d, di) => (
                <FlipDigit key={di} value={d} vars={vars} width={cardW} height={cardH} fontSize={fs * 0.84} duration={duration} />
              ))}
            </div>
            {cfg.showLabels ? <div className="fsc-flip-label">{labels[gi]}</div> : null}
          </div>
        ))}
        {t.use24 ? null : (
          // Split-flap AM/PM card: same card colours, hinge line and digit colour as the digits.
          <div className="fsc-flip-period" aria-label={t.ampm} style={{ marginLeft: fs * 0.14 }}>
            <div
              className="flip-card fsc-flip-period-card"
              style={{ ...vars, width: cardW * 1.15, height: cardH * 0.4, fontSize: fs * 0.2 }}
            >
              <span className="fsc-flip-period-top" style={{ background: flapColor }} aria-hidden="true" />
              <span className="fsc-flip-period-text">{t.ampm}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
