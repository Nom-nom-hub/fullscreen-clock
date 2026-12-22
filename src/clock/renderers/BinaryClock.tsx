import { memo } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { binaryTime, resolveHourCycle } from '../format';
import { useTimeTick } from '../hooks';
import { getZonedParts } from '../time';

interface Props {
  el: DesignElement;
  settings: Settings;
}

export const BinaryClock = memo(function BinaryClock({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const showSeconds = !!cfg.showSeconds;
  const now = useTimeTick(1000);
  const parts = getZonedParts(now, cfg.timezone);
  const rep = cfg.representation === 'binary-5' || cfg.representation === 'binary-6' ? cfg.representation : 'bcd';
  const cycle = resolveHourCycle(cfg.hourCycle, settings.time.hourCycle);
  const cols = binaryTime(parts, showSeconds, rep, cycle);
  const period = cycle === '12h' ? (parts.hour < 12 ? 'AM' : 'PM') : null;
  const dot = Math.max(6, Number(cfg.dotSize) || 26);
  const gap = Math.max(0, Number(cfg.gap) || 10);
  const on = cfg.onColor || '#7df9c7';
  const off = cfg.offColor || 'rgba(255,255,255,0.08)';
  const labelColor: string = cfg.labelColor || el.style.color;
  const labelSize = Math.max(8, el.style.fontSize);

  if (rep === 'bcd') {
    const rows = Math.max(...cols.map((c) => c.bits.length));
    return (
      <div className="fsc-binary" style={{ gap, color: labelColor, fontSize: labelSize }} role="img" aria-label="Binary clock">
        <div className="fsc-binary-cols" style={{ gap }}>
          {cols.map((c, ci) => (
            <div className="fsc-binary-col" key={ci} style={{ gap }}>
              {Array.from({ length: rows }).map((_, ri) => {
                const offset = ri - (rows - c.bits.length);
                const active = offset >= 0 ? c.bits[offset] : false;
                return <span key={ri} className="fsc-binary-dot" style={{ width: dot, height: dot, background: active ? on : off, boxShadow: active ? `0 0 ${dot * 0.55}px ${on}` : undefined }} />;
              })}
              {cfg.showLabels ? <span className="fsc-binary-label">{c.label}</span> : null}
            </div>
          ))}
        </div>
        {period ? <span className="fsc-binary-label fsc-binary-period">{period}</span> : null}
      </div>
    );
  }

  const vertical = !!cfg.vertical;
  return (
    <div className="fsc-binary" style={{ gap, color: labelColor, fontSize: labelSize }} role="img" aria-label="Binary clock">
      <div className="fsc-binary-rows" style={{ gap, flexDirection: vertical ? 'column' : 'row' }}>
        {cols.map((c, ri) => (
          <div className="fsc-binary-row" key={ri} style={{ gap }}>
            {cfg.showLabels ? <span className="fsc-binary-label fsc-binary-rowlabel">{c.label}</span> : null}
            <div className="fsc-binary-bits" style={{ gap, flexDirection: vertical ? 'column' : 'row' }}>
              {c.bits.map((b, bi) => (
                <span key={bi} className="fsc-binary-dot" style={{ width: dot, height: dot, background: b ? on : off, boxShadow: b ? `0 0 ${dot * 0.55}px ${on}` : undefined }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      {period ? <span className="fsc-binary-label fsc-binary-period">{period}</span> : null}
    </div>
  );
});
