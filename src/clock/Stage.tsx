import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Design, Settings } from '../schema/types';
import { BackgroundView } from './Background';
import { ElementView } from './ElementView';
import { adaptDesignToTheme, resolveClockTheme, type ClockTheme } from './palette';
import { applyVariant } from './variants';
import { applyTimeline, sampleTimeline } from './timeline';
import { canonicalViewport, resolveResponsiveDesign } from '../layout/responsive';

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
  /**
   * Timeline time in ms. undefined = auto-play the design timeline with requestAnimationFrame;
   * negative = timeline off; a number >= 0 = static sample at that time (editor scrubbing).
   */
  timelineTime?: number;
  /** 0 = base design, 1..n = design.variants[index - 1]. */
  variantIndex?: number;
}

/**
 * The rendering engine surface. Renders one design at its logical resolution.
 * Scale is applied by StageSurface — the editor and Clock Mode both use this.
 */
export const Stage = memo(function Stage({ design, settings, playing = true, playKey = 0, background = true, children, className, style, timelineTime, variantIndex = 0 }: StageProps) {
  const active = useMemo(() => applyVariant(design, variantIndex), [design, variantIndex]);
  const sorted = useMemo(() => [...active.elements].sort((a, b) => a.z - b.z), [active.elements]);
  const { width, height } = active.canvas;
  const timeline = active.timeline;
  // Auto-play only when a timeline exists and the caller did not pass an explicit time.
  const autoPlay = !!timeline && timelineTime === undefined && playing && !settings.reducedMotion;
  const [autoMs, setAutoMs] = useState(0);

  useEffect(() => {
    if (!timeline || !autoPlay) return;
    let raf = 0;
    let start: number | null = null;
    let stoppedAtEnd = false;
    setAutoMs(0);
    const tick = (now: number) => {
      if (start === null) start = now;
      const elapsed = now - start;
      if (!timeline.loop && elapsed >= timeline.duration) {
        setAutoMs(timeline.duration);
        stoppedAtEnd = true;
        return;
      }
      setAutoMs(elapsed);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stoppedAtEnd = true;
      cancelAnimationFrame(raf);
      void stoppedAtEnd;
    };
  }, [timeline, autoPlay, playKey, active.id]);

  const sampleMs = timeline ? (timelineTime !== undefined ? (timelineTime >= 0 ? timelineTime : -1) : autoPlay ? autoMs : -1) : -1;
  const overrides = useMemo(() => (timeline && sampleMs >= 0 ? sampleTimeline(timeline, sampleMs) : null), [timeline, sampleMs]);

  return (
    <div
      className={`fsc-stage ${className ?? ''}`}
      style={{ width, height, ...(background ? null : { background: 'transparent' }), ...style }}
      data-quality={settings.animationQuality}
      data-play={playing ? 'true' : 'false'}
      data-variant={variantIndex > 0 ? variantIndex : undefined}
    >
      {background ? <BackgroundView background={active.canvas.background} width={width} height={height} playing={playing} quality={settings.animationQuality} reducedMotion={settings.reducedMotion} /> : null}
      {sorted.map((el) => {
        if (!el.visible && !children) return null;
        const scaleRef = { value: 1 };
        const adjusted = overrides ? applyTimeline(el, overrides[el.id], scaleRef) : el;
        return <ElementView key={`${playKey}:${el.id}`} el={adjusted} settings={settings} scale={scaleRef.value} playing={playing} />;
      })}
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

/** Measure the rendered surface in CSS pixels so the layout can follow its real shape. */
function useSurfaceSize(ref: React.RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const compute = () => {
      const r = node.getBoundingClientRect();
      if (!r.width || !r.height) return;
      setSize((prev) => (Math.abs(prev.width - r.width) < 0.5 && Math.abs(prev.height - r.height) < 0.5 ? prev : { width: r.width, height: r.height }));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(node);
    return () => ro.disconnect();
  }, [ref]);
  return size;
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
  timelineTime,
  variantIndex = 0,
}: StageProps & { mode?: 'contain' | 'cover' | 'safe'; theme?: ClockTheme }) {
  const ref = useRef<HTMLDivElement>(null);
  // Clock tone: explicit theme (Clock Mode toggle) or the app setting (auto follows the app theme).
  const clockTheme: ClockTheme = theme ?? resolveClockTheme(settings);
  // Apply the variant first so the tone adapter and the stage render the same elements and background.
  const base = useMemo(() => applyVariant(design, variantIndex), [design, variantIndex]);
  const themed = useMemo(() => adaptDesignToTheme(base, clockTheme), [base, clockTheme]);
  const size = useSurfaceSize(ref);
  const viewport = useMemo(() => {
    const w = size.width || themed.canvas.width;
    const h = size.height || themed.canvas.height;
    return canonicalViewport(w, h);
  }, [size.width, size.height, themed.canvas.width, themed.canvas.height]);
  const resolved = useMemo(() => resolveResponsiveDesign(themed, viewport), [themed, viewport.width, viewport.height]);
  const { width, height } = resolved.canvas;
  const scales = useMemo(() => {
    const cw = size.width;
    const ch = size.height;
    if (!cw || !ch) return { fit: 0, cover: 0, safe: 0 };
    const { cover, safe } = safeScales(cw, ch, width, height);
    const fit = mode === 'cover' ? cover : mode === 'safe' ? safe : Math.min(cw / width, ch / height);
    return { fit, cover, safe };
  }, [size.width, size.height, width, height, mode]);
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
            <BackgroundView background={resolved.canvas.background} width={width} height={height} playing={playing} quality={settings.animationQuality} reducedMotion={settings.reducedMotion} />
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
          <Stage design={resolved} settings={settings} playing={playing} playKey={playKey} background={false} timelineTime={timelineTime}>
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
        <Stage design={resolved} settings={settings} playing={playing} playKey={playKey} timelineTime={timelineTime}>
          {children}
        </Stage>
      </div>
    </div>
  );
}
