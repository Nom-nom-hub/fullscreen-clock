import { memo, useMemo } from 'react';
import type { DesignElement } from '../../schema/types';
import { sanitizeSvg } from '../../services/svg';

/**
 * Inline SVG graphic. The markup is sanitized twice: once when the design is validated
 * and again here, so a design loaded from any path can never run code.
 */
export const SvgView = memo(function SvgView({ el }: { el: DesignElement }) {
  const cfg = el.config as Record<string, unknown>;
  const tint = typeof cfg.tint === 'string' && cfg.tint ? cfg.tint : el.style.color;
  const markup = useMemo(() => sanitizeSvg(cfg.svg, 60_000), [cfg.svg]);
  if (!markup) {
    return <div className="fsc-svg fsc-svg-empty" aria-hidden="true" />;
  }
  return (
    <div
      className="fsc-svg"
      style={{ color: tint }}
      aria-label={typeof cfg.label === 'string' && cfg.label ? cfg.label : undefined}
      role={typeof cfg.label === 'string' && cfg.label ? 'img' : undefined}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
});
