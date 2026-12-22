import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Design, Settings } from '../schema/types';
import { BackgroundView } from './Background';
import { ElementView } from './ElementView';
import { adaptDesignToTheme, resolveClockTheme, type ClockTheme } from './palette';

interface StageProps {
  design: Design;
  settings: Settings;
  playing?: boolean;
  playKey?: number;
  /** Render the design background. Off when the background is painted by another layer (Clock Mode safe area). */
  background?: boolean;
  /** Extra overlay content rendered in design coordinates (editor selection layer). */
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/**
 * The rendering engine surface. Renders one design at its logical resolution.
 * Scale is applied by StageSurface — the editor and Clock Mode both use this.
 */
export const Stage = memo(function Stage({ design, settings, playing = true, playKey = 0, background = true, children, className, style }: StageProps) {
  const sorted = useMemo(() => [...design.elements].sort((a, b) => a.z - b.z), [design.elements]);
  const { width, height } = design.canvas;
  return (
    <div
      className={`fsc-stage ${className ?? ''}`}
      style={{ width, height, ...(background ? null : { background: 'transparent' }), ...style }}
      data-quality={settings.animationQuality}
      data-play={playing ? 'true' : 'false'}
    >
      {background ? <BackgroundView background={design.canvas.background} width={width} height={height} playing={playing} quality={settings.animationQuality} /> : null}
      {sorted.map((el) =>
        el.visible || children ? <ElementView key={`${playKey}:${el.id}`} el={el} settings={settings} /> : null
      )}
      {children}
    </div>
  );
});

/** Measure an element and return the scale that fits the design inside it. */
export function useFitScale(ref: React.RefObject<HTMLElement | null>, width: number, height: number, mode: 'contain' | 'cover' = 'contain'): number {
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const compute = () => {
      const r = node.getBoundingClientRect();
      const cw = r.width;
      const ch = r.height;
      if (!cw || !ch) return;
      const s = mode === 'cover' ? Math.max(cw / width, ch / height) : Math.min(cw / width, ch / height);
      setScale((prev) => (Math.abs(prev - s) < 0.0005 ? prev : s));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(node);
    return () => ro.disconnect();
  }, [ref, width, height, mode]);
  return scale;
}

/**
 * Scales for a presentation surface:
 * - `cover`: scale that fills the whole viewport with the design canvas (used for the background layer only).
 * - `safe`: scale that fits the whole design canvas inside the viewport with no cropping and no extra margin
 *   (contain). On a 16:9 screen this equals `cover`, so the design fills the screen edge to edge. On other
 *   aspect ratios the whole design stays visible, centered, over the full-bleed background.
 */
export function safeScales(cw: number, ch: number, width: number, height: number): { cover: number; safe: number; margin: number } {
  const cover = Math.max(cw / width, ch / height);
  const safe = Math.max(0.01, Math.min(cw / width, ch / height));
  return { cover, safe, margin: 0 };
}

function useSurfaceScales(ref: React.RefObject<HTMLElement | null>, width: number, height: number, mode: 'contain' | 'cover' | 'safe') {
  const [scales, setScales] = useState({ fit: 0, cover: 0, safe: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const compute = () => {
      const r = node.getBoundingClientRect();
      const cw = r.width;
      const ch = r.height;
      if (!cw || !ch) return;
      const { cover, safe } = safeScales(cw, ch, width, height);
      const fit = mode === 'cover' ? cover : mode === 'safe' ? safe : Math.min(cw / width, ch / height);
      setScales((prev) => (Math.abs(prev.fit - fit) < 0.0005 && Math.abs(prev.cover - cover) < 0.0005 && Math.abs(prev.safe - safe) < 0.0005 ? prev : { fit, cover, safe }));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(node);
    return () => ro.disconnect();
  }, [ref, width, height, mode]);
  return scales;
}

/**
 * Scales a Stage to fit its parent while keeping the logical design resolution.
 * - `contain` letterboxes the whole canvas (editor, thumbnails).
 * - `cover` fills the viewport edge to edge (clips on non-matching aspect ratios).
 * - `safe` fills the background edge to edge and fits the whole design on screen without cropping (Clock Mode).
 */
export function StageSurface({
  design,
  settings,
  playing = true,
  playKey = 0,
  mode = 'contain',
  theme,
  children,
  className,
  style,
}: StageProps & { mode?: 'contain' | 'cover' | 'safe'; theme?: ClockTheme }) {
  const ref = useRef<HTMLDivElement>(null);
  // Clock tone: explicit theme (Clock Mode toggle) or the app setting (auto follows the app theme).
  const clockTheme: ClockTheme = theme ?? resolveClockTheme(settings);
  const themed = useMemo(() => adaptDesignToTheme(design, clockTheme), [design, clockTheme]);
  const { width, height } = themed.canvas;
  const scales = useSurfaceScales(ref, width, height, mode);
  const scale = scales.fit;

  if (mode === 'safe') {
    return (
      <div ref={ref} className={`fsc-surface fsc-surface-safe ${className ?? ''}`} data-clock-theme={clockTheme} style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }}>
        <div
          className="fsc-surface-bg"
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width,
            height,
            transform: `translate(-50%, -50%) scale(${scales.cover || 0.0001})`,
            transformOrigin: 'center center',
            visibility: scales.cover ? 'visible' : 'hidden',
            pointerEvents: 'none',
          }}
        >
          <div className="fsc-stage" style={{ width, height }} data-quality={settings.animationQuality} data-play={playing ? 'true' : 'false'}>
            <BackgroundView background={themed.canvas.background} width={width} height={height} playing={playing} quality={settings.animationQuality} />
          </div>
        </div>
        <div
          className="fsc-surface-inner"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width,
            height,
            transform: `translate(-50%, -50%) scale(${scale || 0.0001})`,
            transformOrigin: 'center center',
            visibility: scale ? 'visible' : 'hidden',
          }}
        >
          <Stage design={themed} settings={settings} playing={playing} playKey={playKey} background={false}>
            {children}
          </Stage>
        </div>
      </div>
    );
  }

  return (
    <div ref={ref} className={`fsc-surface ${className ?? ''}`} data-clock-theme={clockTheme} style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }}>
      <div
        className="fsc-surface-inner"
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width,
          height,
          transform: `translate(-50%, -50%) scale(${scale || 0.0001})`,
          transformOrigin: 'center center',
          visibility: scale ? 'visible' : 'hidden',
        }}
      >
        <Stage design={themed} settings={settings} playing={playing} playKey={playKey}>
          {children}
        </Stage>
      </div>
    </div>
  );
}
