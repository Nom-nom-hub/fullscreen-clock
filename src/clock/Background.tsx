import { memo, useEffect, useRef, useState } from 'react';
import type { Background as BackgroundType } from '../schema/types';
import { gradientCss } from './style';
import { luma, parseColor } from './palette';
import { ShaderBackground } from './ShaderBackground';
import { boundedVideoStart, clearVideoAssetError, reportVideoAssetError, useVideoAsset, videoDisplayState } from '../services/videoBackground';

interface Props {
  background: BackgroundType;
  width: number;
  height: number;
  playing?: boolean;
  quality?: 'full' | 'balanced' | 'low';
  /** App Reduce motion preference: a video background can show its poster still instead. */
  reducedMotion?: boolean;
}

const NOISE_URI =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='160' height='160' filter='url(%23n)' opacity='0.55'/></svg>\")";

/** Background manager: solid, gradient, image, video and animated presets plus overlays. */
export const BackgroundView = memo(function BackgroundView({ background: bg, width, height, playing = true, quality, reducedMotion = false }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);
  const videoSrc = bg.type === 'video' && bg.video.source === 'file' ? bg.video.src : bg.type === 'video' ? bg.video.src : '';
  const resolvedAsset = useVideoAsset(videoSrc);
  const videoState = bg.type === 'video' ? videoDisplayState(bg.video, { reducedMotion, asset: resolvedAsset }) : null;
  const videoKind = videoState?.kind;
  useEffect(() => {
    setVideoReady(false);
  }, [videoSrc, videoKind]);
  // Clear a reported error only when the source changes (or on mount to retry),
  // so the unreadable message stays visible instead of retrying in a loop.
  useEffect(() => {
    if (videoSrc) clearVideoAssetError(videoSrc);
  }, [videoSrc]);
  const layer = (style: React.CSSProperties) => <div className="fsc-bg-layer" style={{ width, height, ...style }} />;

  let base: React.ReactNode = null;
  if (bg.type === 'solid') {
    base = layer({ background: bg.color });
  } else if (bg.type === 'gradient') {
    base = layer({ background: bg.gradient.type === 'radial' ? gradientCss({ ...bg.gradient, type: 'radial' }) : gradientCss(bg.gradient) });
  } else if (bg.type === 'image') {
    const im = bg.image;
    base = (
      <div className="fsc-bg-layer" style={{ width, height, overflow: 'hidden', background: bg.color }}>
        {im.src ? (
          <img
            src={im.src}
            alt=""
            draggable={false}
            style={{
              width: '100%',
              height: '100%',
              objectFit: im.fit,
              objectPosition: im.position,
              filter: `blur(${im.blur}px) brightness(${im.brightness}) contrast(${im.contrast}) saturate(${im.saturation})`,
              opacity: im.opacity,
              transform: im.blur > 0 ? 'scale(1.08)' : undefined,
            }}
          />
        ) : null}
      </div>
    );
  } else if (bg.type === 'video') {
    const v = bg.video;
    const state = videoState ?? { kind: 'color', url: null, showPoster: false, message: '' };
    const poster = (state.showPoster || ((state.kind === 'play' || state.kind === 'loading') && !videoReady)) && v.poster ? v.poster : null;
    base = (
      <div className="fsc-bg-layer" style={{ width, height, overflow: 'hidden', background: bg.color }} data-video-state={state.kind}>
        {poster ? (
          <img
            className="fsc-bg-poster"
            src={poster}
            alt=""
            draggable={false}
            style={{ width: '100%', height: '100%', objectFit: v.fit, opacity: v.opacity }}
          />
        ) : null}
        {state.kind === 'play' && state.url ? (
          <video
            ref={videoRef}
            src={state.url}
            muted={v.muted}
            loop={v.loop}
            autoPlay={playing}
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              try {
                const start = boundedVideoStart(v.start, e.currentTarget.duration);
                if (start > 0) e.currentTarget.currentTime = start;
              } catch {
                /* ignore seek errors */
              }
            }}
            onLoadedData={() => setVideoReady(true)}
            onTimeUpdate={(e) => {
              try {
                const start = boundedVideoStart(v.start, e.currentTarget.duration);
                if (v.loop && start > 0 && e.currentTarget.currentTime < start - 0.3) {
                  e.currentTarget.currentTime = start;
                }
              } catch {
                /* ignore seek errors */
              }
            }}
            onError={() => {
              setVideoReady(false);
              reportVideoAssetError(v.src);
            }}
            style={{ width: '100%', height: '100%', objectFit: v.fit, opacity: videoReady ? v.opacity : 0 }}
          />
        ) : null}
      </div>
    );
  } else if (bg.type === 'animated') {
    const a = bg.animated;
    const vars = {
      width,
      height,
      '--au-a': a.color1,
      '--au-b': a.color2,
      '--au-c': a.color3,
      '--au-speed': `${Math.max(4, 24 / Math.max(0.1, a.speed))}s`,
    } as React.CSSProperties;
    if (a.kind === 'aurora' || a.kind === 'mesh' || a.kind === 'pulse') {
      base = (
        <div className={`fsc-bg-layer fsc-bg-${a.kind}`} style={vars}>
          <span className="blob b1" />
          <span className="blob b2" />
          <span className="blob b3" />
        </div>
      );
    } else {
      base = <div className={`fsc-bg-layer fsc-bg-${a.kind}`} style={vars} />;
    }
  } else if (bg.type === 'shader') {
    base = (
      <div className="fsc-bg-layer fsc-bg-shader" style={{ width, height, background: bg.color }}>
        <ShaderBackground shader={bg.shader} playing={playing} quality={quality} />
      </div>
    );
  }

  // Video playback control
  useEffect(() => {
    const v = videoRef.current;
    if (!v || bg.type !== 'video' || videoState?.kind !== 'play') return;
    v.playbackRate = bg.video.speed;
    if (playing) v.play().catch(() => undefined);
    else v.pause();
  }, [bg.type, bg.video.speed, bg.video.src, bg.video.source, bg.video.loop, playing, videoState?.kind]);

  const showOverlay = bg.overlay.enabled && bg.overlay.opacity > 0;
  const hasFx = bg.noise > 0 || bg.vignette > 0 || bg.scanlines > 0 || showOverlay;
  // Animated backgrounds have dark bases in CSS; this flag switches them to light bases for light-tone clocks.
  const baseColor = parseColor(bg.color);
  const tone = baseColor && luma(baseColor) > 0.5 ? 'light' : 'dark';

  return (
    <div className="fsc-bg" data-tone={tone} style={{ width, height }}>
      {base}
      {bg.type === 'image' && !bg.image.src ? layer({ background: `linear-gradient(135deg, ${bg.color}, #000)` }) : null}
      {bg.type === 'video' && videoState && (videoState.kind === 'missing' || videoState.kind === 'unreadable') ? (
        <div className="fsc-bg-status" role="status">{videoState.message}</div>
      ) : null}
      {hasFx ? (
        <div className="fsc-bg-fx" style={{ width, height }}>
          {showOverlay ? <div className="fsc-bg-layer" style={{ background: bg.overlay.color, opacity: bg.overlay.opacity }} /> : null}
          {bg.vignette > 0 ? <div className="fsc-bg-layer" style={{ background: `radial-gradient(ellipse at center, transparent ${Math.max(10, 70 - bg.vignette * 45)}%, rgba(0,0,0,${0.25 + bg.vignette * 0.6}) 100%)` }} /> : null}
          {bg.scanlines > 0 ? (
            <div
              className="fsc-bg-layer"
              style={{
                backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,${0.55 * bg.scanlines}) 0px, rgba(0,0,0,${0.55 * bg.scanlines}) 1px, transparent 1px, transparent 3px)`,
              }}
            />
          ) : null}
          {bg.noise > 0 ? <div className="fsc-bg-layer fsc-bg-noise" style={{ backgroundImage: NOISE_URI, opacity: bg.noise }} /> : null}
        </div>
      ) : null}
    </div>
  );
});
