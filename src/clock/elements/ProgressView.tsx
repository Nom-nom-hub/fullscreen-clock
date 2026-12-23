import { memo } from 'react';
import type { DesignElement, Gradient, Settings } from '../../schema/types';
import { progressFraction, type ProgressMetric } from '../format';
import { useTimeTick } from '../hooks';
import { gradientCss } from '../style';
import { getZonedParts } from '../time';

interface Props {
  el: DesignElement;
  settings: Settings;
}

export const ProgressView = memo(function ProgressView({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const metric = (['day', 'week', 'month', 'year', 'countdown'].includes(cfg.metric) ? cfg.metric : 'day') as ProgressMetric;
  // Seconds for a countdown, 15 s for day progress (label changes every ~14 min), 60 s for week/month/year.
  // Updating at 250 ms used to restart the width transition every 250 ms and force a layout every frame.
  const now = useTimeTick(metric === 'countdown' ? 1000 : metric === 'day' ? 15_000 : 60_000);
  const parts = getZonedParts(now, cfg.timezone || settings.time.timezone);
  const info = progressFraction(parts, metric, now, cfg.target);
  const color = el.style.color;
  const track = cfg.trackColor || 'rgba(255,255,255,0.1)';
  const thickness = Math.max(2, Number(cfg.thickness) || 10);
  const showLabel = cfg.showLabel !== false;
  const labelColor = cfg.labelColor || el.style.color;
  const labelSize = Math.max(8, Number(cfg.labelSize) || 16);
  const gradient = cfg.ringGradient as Gradient | null;
  const gid = `prog-${el.id}`;
  const ringStroke = gradient && gradient.stops?.length ? `url(#${gid})` : color;

  if (cfg.shape === 'linear') {
    return (
      <div className="fsc-progress-linear">
        <div className="fsc-progress-track" style={{ height: thickness, background: track, borderRadius: thickness }}>
          <div
            className="fsc-progress-fill"
            style={{
              width: '100%',
              transform: `scaleX(${info.fraction})`,
              background: gradient && gradient.stops?.length ? gradientCss(gradient) : color,
              borderRadius: thickness,
              boxShadow: `0 0 ${thickness * 1.6}px ${color}55`,
            }}
          />
        </div>
        {showLabel ? (
          <div className="fsc-progress-label" style={{ color: labelColor, fontSize: labelSize }}>
            {metric === 'countdown' ? info.label : info.label}
          </div>
        ) : null}
      </div>
    );
  }

  const r = 44;
  const c = 2 * Math.PI * r;
  const dash = c * info.fraction;
  return (
    <div className="fsc-progress-circular">
      <svg viewBox="0 0 100 100" width="100%" height="100%" style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          {gradient && gradient.stops?.length ? (
            <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              {gradient.stops.map((s, i) => (
                <stop key={i} offset={`${Math.round(s.position * 100)}%`} stopColor={s.color} />
              ))}
            </linearGradient>
          ) : null}
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke={track} strokeWidth={thickness} />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={ringStroke}
          strokeWidth={thickness}
          strokeLinecap={cfg.cap === 'butt' ? 'butt' : 'round'}
          strokeDasharray={`${dash} ${c - dash}`}
          transform="rotate(-90 50 50)"
          style={{ filter: `drop-shadow(0 0 ${thickness * 0.45}px ${color}66)` }}
        />
      </svg>
      {showLabel ? (
        <div className="fsc-progress-center" style={{ color: labelColor }}>
          <span style={{ fontSize: metric === 'countdown' ? Math.min(labelSize, el.size.width / 9) : labelSize * 1.6 }}>{info.label}</span>
          <span className="fsc-progress-caption" style={{ fontSize: Math.max(8, labelSize * 0.62) }}>
            {metric === 'countdown' ? 'remaining' : `${metric} elapsed`}
          </span>
        </div>
      ) : null}
    </div>
  );
});
