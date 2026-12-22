import { memo } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { cityForZone } from '../cities';
import { digitalTokens, formatDateParts, resolveHourCycle, type DatePart } from '../format';
import { useTimeTick } from '../hooks';
import { formatUtcOffset, getZonedParts, resolveTimeZone } from '../time';

interface Props {
  el: DesignElement;
  settings: Settings;
}

export const DateView = memo(function DateView({ el }: Props) {
  const cfg = el.config as Record<string, any>;
  const now = useTimeTick(15000);
  const parts = getZonedParts(now, cfg.timezone);
  const part = (cfg.part || 'full') as DatePart;
  const format = (cfg.format || 'long') as 'short' | 'medium' | 'long';
  const text = formatDateParts(parts, part, format, cfg.locale || 'en-US');
  return <span className="fsc-line">{text}</span>;
});

export const TimezoneLabelView = memo(function TimezoneLabelView({ el }: Props) {
  const cfg = el.config as Record<string, any>;
  const now = useTimeTick(30000);
  const zone = cfg.timezone && cfg.timezone !== 'local' ? cfg.timezone : resolveTimeZone('local');
  const parts = getZonedParts(now, zone);
  const fmt = cfg.format || 'city';
  let text = '';
  if (fmt === 'zone') text = zone.replace(/_/g, ' ');
  else if (fmt === 'abbr') {
    try {
      const p = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }).formatToParts(new Date(now)).find((x) => x.type === 'timeZoneName');
      text = p?.value || zone;
    } catch {
      text = zone;
    }
  } else text = cityForZone(zone);
  if (cfg.showOffset) text += ` · ${formatUtcOffset(parts.offsetMinutes, 'UTC')}`;
  return <span className="fsc-line">{text}</span>;
});

export const CityLabelView = memo(function CityLabelView({ el }: Props) {
  const cfg = el.config as Record<string, any>;
  const now = useTimeTick(60000);
  void now;
  const city = typeof cfg.city === 'string' && cfg.city.trim() ? cfg.city : cityForZone(resolveTimeZone(cfg.timezone));
  return <span className="fsc-line">{city}</span>;
});

export const UtcOffsetView = memo(function UtcOffsetView({ el }: Props) {
  const cfg = el.config as Record<string, any>;
  const now = useTimeTick(30000);
  const parts = getZonedParts(now, cfg.timezone);
  return <span className="fsc-line">{formatUtcOffset(parts.offsetMinutes, 'UTC')}</span>;
});

export const TimezoneClockView = memo(function TimezoneClockView({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const now = useTimeTick(1000);
  const parts = getZonedParts(now, cfg.timezone);
  const cycle = resolveHourCycle(cfg.hourCycle, settings.time.hourCycle);
  const t = digitalTokens(parts, cycle, { leadingZero: true });
  const sep = typeof cfg.separator === 'string' && cfg.separator.length ? cfg.separator : ':';
  const city = typeof cfg.city === 'string' && cfg.city.trim() ? cfg.city : cityForZone(resolveTimeZone(cfg.timezone || 'local'));
  const dateText = formatDateParts(parts, 'full', 'short', settings.language === 'en' ? 'en-US' : settings.language === 'de' ? 'de-DE' : settings.language === 'fr' ? 'fr-FR' : 'es-ES');
  const em = (k: number) => ({ fontSize: `${k}em` });
  return (
    <div className="fsc-world">
      <div className="fsc-world-city" style={em(0.2)}>{city}</div>
      <div className="fsc-world-time" aria-label={`${city} ${t.hour}${sep}${t.minute}${cfg.showSeconds ? `${sep}${t.second}` : ''}${!t.use24 ? ` ${t.ampm}` : ''}`}>
        {t.hour}
        <span className="fsc-sep">{sep}</span>
        {t.minute}
        {cfg.showSeconds ? (
          <>
            <span className="fsc-sep">{sep}</span>
            {t.second}
          </>
        ) : null}
        {!t.use24 ? <span className="fsc-ampm" style={em(0.3)}>{t.ampm}</span> : null}
      </div>
      {cfg.showDate ? <div className="fsc-world-date" style={em(0.19)}>{dateText}</div> : null}
      {cfg.showOffset ? <div className="fsc-world-offset" style={em(0.15)}>{formatUtcOffset(parts.offsetMinutes, 'UTC')}</div> : null}
    </div>
  );
});
