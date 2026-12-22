import { memo, useEffect, useRef } from 'react';
import type { DesignElement, Gradient, Settings } from '../../schema/types';
import { analogAngles } from '../format';
import { useTimeTick } from '../hooks';
import { gradientCss } from '../style';
import { getZonedParts, timeService } from '../time';

interface Props {
  el: DesignElement;
  settings: Settings;
}

const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

function HandShape({ kind, len, tail, width, color }: { kind: string; len: number; tail: number; width: number; color: string }) {
  if (kind === 'baton') {
    return <rect x={-width * 0.85} y={-len} width={width * 1.7} height={len + tail} rx={width * 0.8} fill={color} />;
  }
  if (kind === 'rounded') {
    return <line x1={0} y1={tail} x2={0} y2={-len} stroke={color} strokeWidth={width * 2.2} strokeLinecap="round" />;
  }
  // classic tapered baton
  return <polygon points={`${-width},${tail} 0,${-len} ${width},${tail}`} fill={color} />;
}

/** Optional small AM/PM text on the dial (between the pivot and the 6 numeral). */
function AnalogPeriod({ tz, color }: { tz: string | undefined; color: string }) {
  const now = useTimeTick(1000);
  const parts = getZonedParts(now, tz);
  return (
    <text x={100} y={137} fill={color} fontSize={8.5} fontFamily="inherit" fontWeight={700} letterSpacing={0.9} textAnchor="middle" dominantBaseline="central">
      {parts.hour < 12 ? 'AM' : 'PM'}
    </text>
  );
}

export const AnalogClock = memo(function AnalogClock({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const tz = cfg.timezone;
  const smooth = cfg.secondMode === 'smooth' && cfg.secondHand !== 'none';
  const direction = cfg.direction === 'ccw' ? 'ccw' : 'cw';
  const hourRef = useRef<SVGGElement>(null);
  const minuteRef = useRef<SVGGElement>(null);
  const secondRef = useRef<SVGGElement>(null);

  const secondHand = cfg.secondHand ?? 'needle';
  useEffect(() => {
    const update = (now: number) => {
      const parts = getZonedParts(now, tz);
      const a = analogAngles(parts, { smooth, direction });
      hourRef.current?.setAttribute('transform', `rotate(${a.hour.toFixed(3)})`);
      minuteRef.current?.setAttribute('transform', `rotate(${a.minute.toFixed(3)})`);
      secondRef.current?.setAttribute('transform', `rotate(${a.second.toFixed(3)})`);
    };
    update(timeService.now());
    // Smooth hand: direct DOM writes each frame (no React re-render). Stepped: update 4x per second.
    return timeService.subscribe(update, smooth ? 16 : 200);
  }, [tz, smooth, direction, secondHand]);

  const initial = analogAngles(getZonedParts(timeService.now(), tz), { smooth: false, direction });

  const dialGradient = cfg.dialGradient as Gradient | null;
  const dialFill = dialGradient && dialGradient.stops?.length ? `url(#dial-${el.id})` : cfg.dialColor || '#ffffff';
  const tickColor = cfg.tickColor || '#111111';
  const ticksMode = cfg.ticks ?? 'major';
  const tickCount = Math.max(12, Math.min(60, Number(cfg.tickCount) || 60));
  const ticks: React.ReactNode[] = [];
  if (ticksMode !== 'none') {
    const count = ticksMode === 'hour' ? 12 : tickCount;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * 360;
      const isMajor = ticksMode === 'hour' ? true : i % (count / 12) === 0;
      if (ticksMode === 'major' && !isMajor) continue;
      const outer = 90;
      const inner = ticksMode === 'hour' ? 81 : isMajor ? 80 : 85;
      const width = ticksMode === 'hour' ? 3.2 : isMajor ? 2.8 : 1.2;
      ticks.push(
        <line
          key={i}
          x1={100}
          y1={100 - outer}
          x2={100}
          y2={100 - inner}
          stroke={tickColor}
          strokeWidth={width}
          strokeLinecap="round"
          transform={`rotate(${angle} 100 100)`}
        />
      );
    }
  }

  const numerals: React.ReactNode[] = [];
  if (cfg.numerals === 'arabic' || cfg.numerals === 'roman') {
    const nSize = Math.max(6, Number(cfg.numeralSize) || 13);
    const radius = 66;
    for (let i = 0; i < 12; i++) {
      const angle = (i * 30 * Math.PI) / 180;
      const x = 100 + radius * Math.sin(angle);
      const y = 100 - radius * Math.cos(angle);
      const label = cfg.numerals === 'roman' ? ROMAN[i] : String(i === 0 ? 12 : i);
      numerals.push(
        <text
          key={i}
          x={x}
          y={y}
          fill={cfg.numeralColor || '#111111'}
          fontSize={cfg.numerals === 'roman' ? nSize * 0.82 : nSize}
          fontFamily={el.style.fontFamily === 'serif' || el.style.fontFamily === 'elegant' ? 'Georgia, serif' : 'inherit'}
          fontWeight={600}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {label}
        </text>
      );
    }
  }

  // AM/PM indicator: Auto shows it only in the app's 12-hour cycle; On always shows it; Off never.
  // Older elements saved with the temporary boolean `showPeriod` keep working (true = On).
  const periodMode: 'auto' | 'on' | 'off' =
    cfg.periodIndicator === 'on' || cfg.periodIndicator === 'off'
      ? cfg.periodIndicator
      : cfg.showPeriod === true
        ? 'on'
        : 'auto';
  const showPeriod = periodMode === 'on' || (periodMode === 'auto' && settings.time.hourCycle === '12h');

  const clockwise = direction === 'cw';
  const secondKind = secondHand === 'baton' ? 'baton' : 'needle';
  const shadowId = `hs-${el.id}`;
  const dialId = `dial-${el.id}`;

  return (
    <svg viewBox="0 0 200 200" width="100%" height="100%" style={{ overflow: 'visible', display: 'block' }} role="img" aria-label="Analog clock">
      <defs>
        {dialGradient && dialGradient.stops?.length ? (
          <radialGradient id={dialId} cx="50%" cy="42%" r="65%">
            {dialGradient.stops.map((s, i) => (
              <stop key={i} offset={`${Math.round(s.position * 100)}%`} stopColor={s.color} />
            ))}
          </radialGradient>
        ) : null}
        {cfg.shadow ? (
          <filter id={shadowId} x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="2.5" stdDeviation="2.2" floodColor="#000000" floodOpacity="0.28" />
          </filter>
        ) : null}
      </defs>

      {/* Dial */}
      <circle cx="100" cy="100" r="97" fill={dialFill} />
      {Number(cfg.borderWidth) > 0 ? (
        <circle cx="100" cy="100" r={97 - Number(cfg.borderWidth) / 2} fill="none" stroke={cfg.borderColor || '#111111'} strokeWidth={Number(cfg.borderWidth)} />
      ) : null}
      {ticks}
      {numerals}

      {/* Hands (drawn around the origin, translated to the dial centre) */}
      <g filter={cfg.shadow ? `url(#${shadowId})` : undefined} transform="translate(100 100)">
        <g ref={hourRef} transform={`rotate(${initial.hour.toFixed(3)})`}>
          <HandShape kind={cfg.hourHand ?? 'classic'} len={47} tail={11} width={4.2} color={cfg.hourColor || '#111111'} />
        </g>
        <g ref={minuteRef} transform={`rotate(${initial.minute.toFixed(3)})`}>
          <HandShape kind={cfg.minuteHand ?? 'classic'} len={71} tail={13} width={2.9} color={cfg.minuteColor || '#111111'} />
        </g>
        {secondHand !== 'none' && cfg.secondMode !== 'smooth' ? (
          <g ref={secondRef} transform={`rotate(${initial.second.toFixed(3)})`}>
            {secondKind === 'baton' ? (
              <rect x={-0.9} y={-86} width={1.8} height={102} rx={0.9} fill={cfg.secondColor || '#e5484d'} />
            ) : (
              <>
                <line x1={0} y1={16} x2={0} y2={-86} stroke={cfg.secondColor || '#e5484d'} strokeWidth={1.7} strokeLinecap="round" />
                <circle cx={0} cy={9} r={3.4} fill={cfg.secondColor || '#e5484d'} />
              </>
            )}
          </g>
        ) : null}
      </g>
      {/* Smooth second hand is rendered outside the filter for performance and updated per frame */}
      {secondHand !== 'none' && cfg.secondMode === 'smooth' ? (
        <g transform="translate(100 100)">
          <g ref={secondRef} transform={`rotate(${initial.second.toFixed(3)})`}>
            {secondKind === 'baton' ? (
              <rect x={-0.9} y={-86} width={1.8} height={102} rx={0.9} fill={cfg.secondColor || '#e5484d'} />
            ) : (
              <>
                <line x1={0} y1={16} x2={0} y2={-86} stroke={cfg.secondColor || '#e5484d'} strokeWidth={1.7} strokeLinecap="round" />
                <circle cx={0} cy={9} r={3.4} fill={cfg.secondColor || '#e5484d'} />
              </>
            )}
          </g>
        </g>
      ) : null}
      {/* Pivot */}
      <circle cx="100" cy="100" r="5.4" fill={cfg.pivotColor || '#111111'} />
      <circle cx="100" cy="100" r={secondHand === 'none' ? 2.2 : 2} fill={secondHand === 'none' ? (cfg.hourColor || '#111111') : (cfg.secondColor || '#e5484d')} />
      {showPeriod ? <AnalogPeriod tz={tz} color={cfg.numeralColor || cfg.tickColor || '#111111'} /> : null}
      {!clockwise ? null : null}
    </svg>
  );
});
