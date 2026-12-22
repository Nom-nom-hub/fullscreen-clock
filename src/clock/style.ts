import type { CSSProperties } from 'react';
import type { DesignElement, Gradient } from '../schema/types';
import { fontStack } from '../schema/types';

export function gradientCss(g: Gradient | null | undefined): string | undefined {
  if (!g || !g.stops || g.stops.length === 0) return undefined;
  const stops = [...g.stops].sort((a, b) => a.position - b.position).map((s) => `${s.color} ${Math.round(s.position * 100)}%`).join(', ');
  if (g.type === 'radial') return `radial-gradient(circle at 50% 50%, ${stops})`;
  const rad = ((g.angle - 90) * Math.PI) / 180;
  const x = Math.cos(rad) / 2;
  const y = Math.sin(rad) / 2;
  return `linear-gradient(${g.angle}deg, ${stops})`;
}

/** Wrapper around one element: placement, rotation, visibility and animation. */
export function wrapperStyle(el: DesignElement): CSSProperties {
  const a = el.animation;
  const style = {
    position: 'absolute' as const,
    left: el.position.x - el.size.width / 2,
    top: el.position.y - el.size.height / 2,
    width: el.size.width,
    height: el.size.height,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
    transformOrigin: 'center center',
    opacity: el.opacity,
    zIndex: Math.round(el.z),
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
    visibility: el.visible ? 'visible' : 'hidden',
    '--anim-dur': `${a.duration}ms`,
    '--anim-delay': `${a.delay}ms`,
    '--anim-ease': a.easing,
    '--anim-intensity': a.intensity,
  };
  return style as CSSProperties;
}

/** Inner content: typography, text paint, box background, border, effects. */
export function contentStyle(el: DesignElement): CSSProperties {
  const s = el.style;
  const cs: CSSProperties = {
    fontFamily: fontStack(s.fontFamily),
    fontSize: s.fontSize,
    fontWeight: s.fontWeight,
    fontStyle: s.fontStyle,
    letterSpacing: `${s.letterSpacing}em`,
    lineHeight: s.lineHeight,
    textAlign: s.textAlign,
    textTransform: s.textTransform,
    color: s.color,
    width: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    alignItems: s.textAlign === 'left' ? 'flex-start' : s.textAlign === 'right' ? 'flex-end' : 'center',
    justifyContent: 'center',
    fontVariantNumeric: 'tabular-nums',
    WebkitFontSmoothing: 'antialiased',
    position: 'relative',
  };

  // Text paint
  if (s.colorGradient) {
    cs.backgroundImage = gradientCss(s.colorGradient);
    cs.WebkitBackgroundClip = 'text';
    cs.backgroundClip = 'text';
    cs.color = 'transparent';
    cs.WebkitTextFillColor = 'transparent';
  }

  // Box paint
  if (s.background.enabled) {
    if (s.background.gradient) cs.backgroundImage = gradientCss(s.background.gradient);
    else cs.backgroundColor = s.background.color;
    cs.borderRadius = s.background.borderRadius;
    cs.padding = `${s.background.paddingY}px ${s.background.paddingX}px`;
    cs.width = 'auto';
    cs.height = 'auto';
    cs.minWidth = '100%';
    cs.minHeight = '100%';
  }

  // Border
  if (s.border.enabled) {
    cs.border = `${s.border.width}px solid ${s.border.color}`;
    if (!s.background.enabled) cs.borderRadius = s.border.radius;
  }

  // Text shadows: outline + glow + drop shadow
  const shadows: string[] = [];
  if (s.outline.enabled && s.outline.width > 0) {
    const w = s.outline.width;
    const dirs = [
      [w, 0], [-w, 0], [0, w], [0, -w], [w, w], [-w, w], [w, -w], [-w, -w],
      [w * 0.5, w], [-w * 0.5, w], [w * 0.5, -w], [-w * 0.5, -w], [w, w * 0.5], [-w, w * 0.5], [w, -w * 0.5], [-w, -w * 0.5],
    ];
    dirs.forEach(([x, y]) => shadows.push(`${x}px ${y}px 0 ${s.outline.color}`));
  }
  if (s.glow.enabled) {
    const b = s.glow.blur;
    const k = s.glow.intensity;
    shadows.push(`0 0 ${b * k}px ${s.glow.color}`, `0 0 ${b * 2 * k}px ${s.glow.color}`);
  }
  if (s.shadow.enabled) {
    shadows.push(`${s.shadow.x}px ${s.shadow.y}px ${s.shadow.blur}px ${s.shadow.color}`);
  }
  if (!s.colorGradient && shadows.length) cs.textShadow = shadows.join(', ');
  // For gradient text, glow/shadow goes through a drop-shadow filter
  if (s.colorGradient && s.glow.enabled) {
    cs.filter = `drop-shadow(0 0 ${s.glow.blur * s.glow.intensity}px ${s.glow.color})`;
  }
  if (s.blur > 0) cs.filter = `${cs.filter ? `${cs.filter} ` : ''}blur(${s.blur}px)`;
  return cs;
}

export function niceHex(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  if (h.length === 6) {
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}
