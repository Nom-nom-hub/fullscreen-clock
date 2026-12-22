import { memo } from 'react';
import type { DesignElement } from '../../schema/types';
import { gradientCss } from '../style';

export const TextView = memo(function TextView({ el }: { el: DesignElement }) {
  const cfg = el.config as Record<string, any>;
  const text = typeof cfg.text === 'string' ? cfg.text : '';
  return <div className="fsc-text">{text}</div>;
});

export const DividerView = memo(function DividerView({ el }: { el: DesignElement }) {
  const cfg = el.config as Record<string, any>;
  const s = el.style;
  const thickness = Math.max(1, Number(cfg.thickness) || 2);
  const paint = s.fillGradient ? gradientCss(s.fillGradient) : s.fill !== '#ffffff' ? s.fill : s.color;
  const vertical = cfg.orientation === 'vertical';
  const base: React.CSSProperties = {
    width: vertical ? thickness : '100%',
    height: vertical ? '100%' : thickness,
    background: paint,
    borderRadius: thickness,
  };
  if (cfg.style === 'gradient') {
    base.background = vertical
      ? 'linear-gradient(180deg, transparent, currentColor 20%, currentColor 80%, transparent)'
      : 'linear-gradient(90deg, transparent, currentColor 20%, currentColor 80%, transparent)';
    base.color = paint;
  } else if (cfg.style === 'dashed' || cfg.style === 'dotted') {
    base.background = 'none';
    base.borderTop = vertical ? undefined : `${thickness}px ${cfg.style} ${paint}`;
    base.borderLeft = vertical ? `${thickness}px ${cfg.style} ${paint}` : undefined;
    base.width = vertical ? 0 : '100%';
    base.height = vertical ? '100%' : 0;
  }
  return (
    <div className="fsc-divider" style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={base} />
    </div>
  );
});

export const ShapeView = memo(function ShapeView({ el }: { el: DesignElement }) {
  const cfg = el.config as Record<string, any>;
  const s = el.style;
  const paint = s.fillGradient ? gradientCss(s.fillGradient) : s.fill;
  const shape = cfg.shape || 'circle';
  const strokeW = Math.max(0, Number(cfg.strokeWidth) || 0);
  const box: React.CSSProperties = { width: '100%', height: '100%', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' };

  if (shape === 'circle') {
    return <div style={{ ...box }}><div style={{ width: '100%', height: '100%', borderRadius: '50%', background: paint, border: strokeW > 0 ? `${strokeW}px solid ${cfg.strokeColor || '#fff'}` : undefined, boxSizing: 'border-box' }} /></div>;
  }
  if (shape === 'ring') {
    return <div style={{ ...box }}><div style={{ width: '100%', height: '100%', borderRadius: '50%', border: `${Math.max(2, strokeW || 8)}px solid ${cfg.strokeColor || paint}`, boxSizing: 'border-box' }} /></div>;
  }
  if (shape === 'square') {
    const radius = s.shapeRadius || 0;
    return <div style={{ ...box }}><div style={{ width: '100%', height: '100%', borderRadius: radius, background: paint, border: strokeW > 0 ? `${strokeW}px solid ${cfg.strokeColor || '#fff'}` : undefined, boxSizing: 'border-box' }} /></div>;
  }
  if (shape === 'diamond') {
    return <div style={{ ...box }}><div style={{ width: '70%', height: '70%', background: paint, transform: 'rotate(45deg)', borderRadius: s.shapeRadius || 0 }} /></div>;
  }
  if (shape === 'triangle') {
    return (
      <div style={{ ...box }}>
        <div style={{ width: '100%', height: '100%', background: paint, clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)' }} />
      </div>
    );
  }
  if (shape === 'line') {
    return <div style={{ ...box }}><div style={{ width: '100%', height: Math.max(1, strokeW || 2), background: paint, borderRadius: 99 }} /></div>;
  }
  // soft glow
  return (
    <div style={{ ...box }}>
      <div style={{ width: '100%', height: '100%', borderRadius: '50%', background: `radial-gradient(circle, ${paint} 0%, transparent 70%)`, filter: 'blur(8px)' }} />
    </div>
  );
});
