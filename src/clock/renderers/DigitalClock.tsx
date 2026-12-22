import { memo } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { digitalTokens, resolveHourCycle } from '../format';
import { useTimeTick } from '../hooks';
import { getZonedParts } from '../time';

interface Props {
  el: DesignElement;
  settings: Settings;
}

export const DigitalClock = memo(function DigitalClock({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const showSeconds = cfg.showSeconds !== false;
  const showMs = !!cfg.showMilliseconds && showSeconds;
  const now = useTimeTick(showMs ? 32 : 1000);
  const parts = getZonedParts(now, cfg.timezone);
  const cycle = resolveHourCycle(cfg.hourCycle, settings.time.hourCycle);
  const t = digitalTokens(parts, cycle, { leadingZero: cfg.leadingZero !== false, showMs });
  const sep = typeof cfg.separator === 'string' && cfg.separator.length ? cfg.separator : ':';
  const sepStyle = { opacity: cfg.separatorBlink && parts.second % 2 === 1 ? 0.18 : 1 };
  const hourColor = cfg.hourColor || undefined;
  const minuteColor = cfg.minuteColor || undefined;
  const secondColor = cfg.secondColor || undefined;
  // 12-hour time always carries an AM/PM cue; 24-hour time never does.
  const showAmPm = cycle === '12h';
  const spacing = typeof cfg.digitSpacing === 'number' ? cfg.digitSpacing : 0;

  return (
    <div className="fsc-digital" style={{ letterSpacing: `${spacing}em` }} aria-label={`${t.hour} ${sep} ${t.minute}${showSeconds ? ` ${sep} ${t.second}` : ''} ${showAmPm ? t.ampm : ''}`}>
      <span style={{ color: hourColor }}>{t.hour}</span>
      <span className="fsc-sep" style={sepStyle}>{sep}</span>
      <span style={{ color: minuteColor }}>{t.minute}</span>
      {showSeconds ? (
        <>
          <span className="fsc-sep" style={sepStyle}>{sep}</span>
          <span style={{ color: secondColor }}>{t.second}</span>
        </>
      ) : null}
      {showMs ? (
        <span className="fsc-ms" style={{ color: secondColor }} aria-hidden="true">
          <span className="fsc-sep">.</span>
          {t.ms}
        </span>
      ) : null}
      {showAmPm ? (
        <span className="fsc-ampm" style={{ color: hourColor || undefined }}>{t.ampm}</span>
      ) : null}
    </div>
  );
});
