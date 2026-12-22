import { memo, useEffect, useMemo, useState } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { monthGrid, moonPhase, sunTimesUTC } from '../ambient';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function hourCycle24(settings: Settings): boolean {
  return settings.time?.hourCycle !== '12h';
}

export function minutesToClock(min: number | null, settings: Settings): string {
  if (min === null || !Number.isFinite(min)) return '--:--';
  const total = Math.round(((min % 1440) + 1440) % 1440);
  const h24 = Math.floor(total / 60) % 24;
  const m = total % 60;
  if (hourCycle24(settings)) return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Ticking clock for widgets: updates every 30 seconds (or faster when a test date is injected). */
function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

function MoonPhaseWidget({ cfg, now }: { cfg: Record<string, any>; now: Date }) {
  const accent = typeof cfg.accentColor === 'string' ? cfg.accentColor : '#ffb86b';
  const text = typeof cfg.textColor === 'string' ? cfg.textColor : '#ffffff';
  const track = typeof cfg.trackColor === 'string' ? cfg.trackColor : 'rgba(255,255,255,0.14)';
  const showLabel = cfg.showLabel !== false;
  const info = moonPhase(now);
  // The lit part is a half-disc flipped for the waning half; its width follows the illumination.
  const litW = Math.max(0.5, info.illumination * 44);
  const flip = info.waxing ? 1 : -1;
  return (
    <svg viewBox="0 0 260 260" width="100%" height="100%" role="img" aria-label={`Moon phase: ${info.name}`}>
      <defs>
        <radialGradient id="fsc-moon-lit" cx="38%" cy="34%" r="75%">
          <stop offset="0%" stopColor={accent} stopOpacity="1" />
          <stop offset="100%" stopColor={accent} stopOpacity="0.72" />
        </radialGradient>
        <clipPath id="fsc-moon-disc">
          <circle cx="130" cy="112" r="64" />
        </clipPath>
      </defs>
      <circle cx="130" cy="112" r="72" fill="none" stroke={track} strokeWidth="2" />
      <g clipPath="url(#fsc-moon-disc)">
        <circle cx="130" cy="112" r="64" fill={track} />
        <ellipse cx="130" cy="112" rx={litW} ry="64" fill="url(#fsc-moon-lit)" transform={`translate(${130 - 130}, 0)`} />
        <path
          d={info.waxing
            ? `M130 48 A64 64 0 0 1 130 176 A${litW} 64 0 0 ${info.illumination >= 0.5 ? 1 : 0} 130 48 Z`
            : `M130 48 A64 64 0 0 0 130 176 A${litW} 64 0 0 ${info.illumination >= 0.5 ? 0 : 1} 130 48 Z`}
          fill="url(#fsc-moon-lit)"
          opacity={flip > 0 ? 1 : 1}
        />
        {info.illumination > 0.94 ? <circle cx="130" cy="112" r="64" fill="url(#fsc-moon-lit)" /> : null}
      </g>
      <circle cx="130" cy="112" r="2" fill={text} opacity="0.35" />
      {showLabel ? (
        <>
          <text x="130" y="212" textAnchor="middle" fill={text} fontSize="17" fontWeight="600" fontFamily="inherit">
            {info.name}
          </text>
          <text x="130" y="236" textAnchor="middle" fill={text} fontSize="13" fontWeight="500" fontFamily="inherit" opacity="0.66">
            {Math.round(info.illumination * 100)}% lit
          </text>
        </>
      ) : null}
    </svg>
  );
}

function SunArcWidget({ cfg, now, settings }: { cfg: Record<string, any>; now: Date; settings: Settings }) {
  const accent = typeof cfg.accentColor === 'string' ? cfg.accentColor : '#ffb86b';
  const text = typeof cfg.textColor === 'string' ? cfg.textColor : '#ffffff';
  const track = typeof cfg.trackColor === 'string' ? cfg.trackColor : 'rgba(255,255,255,0.14)';
  const showLabel = cfg.showLabel !== false;
  const lat = Number(settings.weather?.latitude) || 0;
  const lon = Number(settings.weather?.longitude) || 0;
  const info = sunTimesUTC(now, lat, lon);
  // Semicircle from (40, 170) to (220, 170), radius 90.
  const cx = 130;
  const cy = 170;
  const r = 90;
  const angle = Math.PI * (1 - (info.up ? info.progress : 0));
  const sunX = cx + Math.cos(angle) * r;
  const sunY = cy - Math.sin(angle) * r;
  return (
    <svg viewBox="0 0 260 260" width="100%" height="100%" role="img" aria-label={`Sun arc: ${info.up ? 'day' : 'night'}, ${Math.round(info.progress * 100)}%`}>
      <defs>
        <linearGradient id="fsc-sun-arc" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={track} />
          <stop offset="50%" stopColor={accent} stopOpacity="0.85" />
          <stop offset="100%" stopColor={track} />
        </linearGradient>
      </defs>
      <path d={`M${cx - r} ${cy} A${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="url(#fsc-sun-arc)" strokeWidth="4" strokeLinecap="round" />
      <line x1="24" y1={cy} x2="236" y2={cy} stroke={track} strokeWidth="2" strokeLinecap="round" />
      <circle cx={sunX} cy={sunY} r="15" fill={accent} opacity={info.up ? 0.22 : 0.08} />
      <circle cx={sunX} cy={sunY} r="8" fill={info.up ? accent : track} />
      {showLabel ? (
        <>
          <text x={cx - r} y="204" textAnchor="middle" fill={text} fontSize="13" fontWeight="600" fontFamily="inherit">
            {info.sunriseMin === null ? (info.daylightMin > 0 ? 'Polar day' : 'Polar night') : minutesToClock(info.sunriseMin, settings)}
          </text>
          <text x={cx + r} y="204" textAnchor="middle" fill={text} fontSize="13" fontWeight="600" fontFamily="inherit">
            {info.sunsetMin === null ? '' : minutesToClock(info.sunsetMin, settings)}
          </text>
          <text x="130" y="232" textAnchor="middle" fill={text} fontSize="13" fontWeight="500" fontFamily="inherit" opacity="0.66">
            {info.up ? `${Math.round(info.progress * 100)}% of daylight` : 'Night'}
          </text>
        </>
      ) : null}
    </svg>
  );
}

function CalendarWidget({ cfg, now, settings }: { cfg: Record<string, any>; now: Date; settings: Settings }) {
  const accent = typeof cfg.accentColor === 'string' ? cfg.accentColor : '#ffb86b';
  const text = typeof cfg.textColor === 'string' ? cfg.textColor : '#ffffff';
  const track = typeof cfg.trackColor === 'string' ? cfg.trackColor : 'rgba(255,255,255,0.14)';
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const cells = monthGrid(year, month, 0);
  const cell = 30;
  const gap = 3;
  const startX = (260 - (7 * cell + 6 * gap)) / 2;
  const startY = 62;
  const monthName = settings.language === 'es' ? ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][month]
    : settings.language === 'fr' ? ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][month]
      : settings.language === 'de' ? ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][month]
        : MONTHS[month];
  return (
    <svg viewBox="0 0 260 260" width="100%" height="100%" role="img" aria-label={`Calendar: ${monthName} ${year}`}>
      <text x="130" y="30" textAnchor="middle" fill={text} fontSize="17" fontWeight="700" fontFamily="inherit" letterSpacing="0.04em">
        {monthName.toUpperCase()} {year}
      </text>
      {WEEKDAYS.map((w, i) => (
        <text
          key={w}
          x={startX + i * (cell + gap) + cell / 2}
          y="50"
          textAnchor="middle"
          fill={text}
          fontSize="10"
          fontWeight="600"
          fontFamily="inherit"
          opacity="0.5"
        >
          {w[0]}
        </text>
      ))}
      {cells.map((c, i) => {
        const col = i % 7;
        const row = Math.floor(i / 7);
        const x = startX + col * (cell + gap);
        const y = startY + row * (cell + gap);
        const isToday = c.inMonth && c.day === today;
        return (
          <g key={i} opacity={c.inMonth ? 1 : 0.28}>
            {isToday ? <circle cx={x + cell / 2} cy={y + cell / 2} r={cell / 2 - 1} fill={accent} /> : null}
            <text
              x={x + cell / 2}
              y={y + cell / 2 + 4}
              textAnchor="middle"
              fill={isToday ? '#0b0c0f' : text}
              fontSize="12"
              fontWeight={isToday ? 700 : 500}
              fontFamily="inherit"
            >
              {c.day}
            </text>
          </g>
        );
      })}
      <line x1={startX} y1={startY + 6 * (cell + gap) + 2} x2={260 - startX} y2={startY + 6 * (cell + gap) + 2} stroke={track} strokeWidth="1" />
    </svg>
  );
}

/** Ambient display widget: moon phase, sun arc or month calendar. */
export const WidgetView = memo(function WidgetView({ el, settings }: { el: DesignElement; settings: Settings }) {
  const cfg = (el.config ?? {}) as Record<string, any>;
  const now = useNow(el.type === 'widget' ? 30_000 : 60_000);
  const kind = cfg.widget;
  const view = useMemo(() => {
    if (kind === 'sun-arc') return <SunArcWidget cfg={cfg} now={now} settings={settings} />;
    if (kind === 'calendar-month') return <CalendarWidget cfg={cfg} now={now} settings={settings} />;
    return <MoonPhaseWidget cfg={cfg} now={now} />;
  }, [kind, cfg, now, settings]);
  return <div className="fsc-widget" style={{ width: '100%', height: '100%' }}>{view}</div>;
});
