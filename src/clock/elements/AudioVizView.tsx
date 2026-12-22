import { memo, useEffect, useRef, useState } from 'react';
import type { DesignElement } from '../../schema/types';
import { enableMicrophone, microphoneActive, subscribeAudio, type AudioFrame } from '../../services/audio';

interface Cfg {
  mode: 'bars' | 'wave' | 'ring' | 'pulse';
  source: 'demo' | 'mic';
  bars: number;
  color: string;
  color2: string;
  trackColor: string;
  sensitivity: number;
  mirror: boolean;
}

/** Deterministic lively signal for the "demo" source (no microphone needed). */
export function demoSample(t: number, bars: number, sensitivity: number, mirror: boolean): number[] {
  const count = Math.max(8, Math.min(96, Math.round(bars)));
  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    const n = i / Math.max(1, count - 1);
    const bass = 0.42 + 0.38 * Math.sin(t * 1.7 + n * 3.1);
    const mid = 0.24 * Math.sin(t * 3.3 + n * 11 + Math.sin(t * 0.6) * 1.8);
    const hi = 0.12 * Math.sin(t * 6.1 - n * 19);
    const falloff = 1 - n * 0.45;
    raw.push(Math.max(0.04, Math.min(1, (0.48 + bass * 0.5 + mid + hi) * falloff * sensitivity)));
  }
  if (!mirror) return raw;
  return raw.map((_, i) => raw[Math.min(i, count - 1 - i)]);
}

function readVar(hex: string, alpha: number): string {
  const s = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) {
    const r = parseInt(s.slice(1, 3), 16);
    const g = parseInt(s.slice(3, 5), 16);
    const b = parseInt(s.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return s;
}

/** Audio-reactive visualization. "Mic" uses the real microphone; "Demo" shows a synthetic signal. */
export const AudioVizView = memo(function AudioVizView({ el, playing = true }: { el: DesignElement; playing?: boolean }) {
  const rawCfg = (el.config ?? {}) as Record<string, unknown>;
  const cfg: Cfg = {
    mode: rawCfg.mode === 'wave' || rawCfg.mode === 'ring' || rawCfg.mode === 'pulse' ? rawCfg.mode : 'bars',
    source: rawCfg.source === 'mic' ? 'mic' : 'demo',
    bars: Math.max(8, Math.min(96, Number(rawCfg.bars) || 32)),
    color: typeof rawCfg.color === 'string' ? rawCfg.color : '#ffb86b',
    color2: typeof rawCfg.color2 === 'string' ? rawCfg.color2 : '#7df9c7',
    trackColor: typeof rawCfg.trackColor === 'string' ? rawCfg.trackColor : 'rgba(255,255,255,0.1)',
    sensitivity: Math.max(0.2, Math.min(3, Number(rawCfg.sensitivity) || 1)),
    mirror: rawCfg.mirror !== false,
  };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const frameRef = useRef<AudioFrame | null>(null);
  const [micOn, setMicOn] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Subscribe to the microphone engine only when this visualization uses the mic.
  useEffect(() => {
    if (cfg.source !== 'mic' || !micOn) return;
    const unsub = subscribeAudio((f) => {
      frameRef.current = f;
    });
    return unsub;
  }, [cfg.source, micOn]);

  useEffect(() => {
    if (cfg.source !== 'mic') {
      setMicOn(false);
      setMicError(null);
      return;
    }
    if (microphoneActive()) setMicOn(true);
  }, [cfg.source]);

  // Draw loop. Paused offscreen or while covering the Library with the scroll handler.
  const elapsedRef = useRef(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let raf = 0;
    let lastSize = '';
    const t0 = performance.now() - elapsedRef.current * 1000;

    const draw = (now: number) => {
      const c = cfgRef.current;
      raf = requestAnimationFrame(draw);
      const parent = canvas.parentElement;
      const cssW = Math.max(1, parent?.clientWidth || canvas.clientWidth || 320);
      const cssH = Math.max(1, parent?.clientHeight || canvas.clientHeight || 120);
      const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
      const key = `${cssW}x${cssH}x${dpr}`;
      if (key !== lastSize) {
        lastSize = key;
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      const t = (now - t0) / 1000;
      const micFrame = c.source === 'mic' && micOn ? frameRef.current : null;
      const bars = c.source === 'mic' && micOn
        ? (micFrame ? micFrame.bands.map((v) => Math.min(1, v * c.sensitivity)) : new Array(c.bars).fill(0))
        : demoSample(t, c.bars, c.sensitivity, c.mirror);
      const wave = c.source === 'mic' && micOn && micFrame?.wave?.length
        ? micFrame.wave
        : Array.from({ length: 48 }, (_, i) => Math.sin(t * 2 + (i / 48) * Math.PI * 4) * 0.35 * Math.sin(t * 0.8 + i * 0.2));
      const level = micFrame ? micFrame.level * c.sensitivity : Math.min(1, 0.4 + 0.3 * Math.sin(t * 1.7));

      const grad = (vertical: boolean) => {
        const g = vertical ? ctx.createLinearGradient(0, cssH, 0, 0) : ctx.createLinearGradient(0, 0, cssW, 0);
        g.addColorStop(0, c.color);
        g.addColorStop(1, c.color2);
        return g;
      };

      if (c.mode === 'bars') {
        const n = bars.length;
        const gap = Math.max(1, cssW * 0.006);
        const bw = Math.max(1, (cssW - gap * (n - 1)) / n);
        ctx.fillStyle = grad(true);
        for (let i = 0; i < n; i++) {
          const h = Math.max(2, bars[i] * cssH * 0.88);
          const x = i * (bw + gap);
          const y = cssH - h;
          const r = Math.min(bw / 2, 6);
          ctx.beginPath();
          ctx.moveTo(x, cssH);
          ctx.lineTo(x, y + r);
          ctx.quadraticCurveTo(x, y, x + r, y);
          ctx.lineTo(x + bw - r, y);
          ctx.quadraticCurveTo(x + bw, y, x + bw, y + r);
          ctx.lineTo(x + bw, cssH);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = c.trackColor;
          ctx.fillRect(x, cssH - 1, bw, 1);
          ctx.fillStyle = grad(true);
        }
      } else if (c.mode === 'wave') {
        const n = wave.length;
        const mid = cssH / 2;
        ctx.lineWidth = Math.max(2, cssH * 0.035);
        ctx.strokeStyle = grad(false);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x = (i / Math.max(1, n - 1)) * cssW;
          const y = mid + wave[i] * cssH * 0.36;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.strokeStyle = c.trackColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, mid);
        ctx.lineTo(cssW, mid);
        ctx.stroke();
      } else if (c.mode === 'ring') {
        const cx = cssW / 2;
        const cy = cssH / 2;
        const base = Math.min(cssW, cssH) * 0.22;
        const n = bars.length;
        ctx.lineCap = 'round';
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          const len = bars[i] * Math.min(cssW, cssH) * 0.26;
          const x1 = cx + Math.cos(a) * base;
          const y1 = cy + Math.sin(a) * base;
          const x2 = cx + Math.cos(a) * (base + len);
          const y2 = cy + Math.sin(a) * (base + len);
          ctx.strokeStyle = i % 2 === 0 ? c.color : c.color2;
          ctx.lineWidth = Math.max(1.5, (Math.PI * 2 * base) / n * 0.42);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        ctx.strokeStyle = c.trackColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, base - 4, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // pulse: concentric rings and spokes driven by level and bands
        const cx = cssW / 2;
        const cy = cssH / 2;
        const minDim = Math.min(cssW, cssH);
        const rings = 4;
        for (let r = 0; r < rings; r++) {
          const band = bars.length ? bars[Math.floor((r * bars.length) / rings)] : level;
          const radius = minDim * (0.1 + r * 0.085) * (1 + band * 0.35);
          ctx.strokeStyle = readVar(r % 2 === 0 ? c.color : c.color2, 0.85 - r * 0.16);
          ctx.lineWidth = Math.max(1.5, minDim * 0.022 * (1 + band));
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(2, radius), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = readVar(c.color, 0.22 + level * 0.4);
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(2, minDim * (0.05 + level * 0.09)), 0, Math.PI * 2);
        ctx.fill();
      }
      elapsedRef.current = t;
    };
    if (playing) raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [cfg.source, playing]);

  const requestMic = async () => {
    setBusy(true);
    setMicError(null);
    const res = await enableMicrophone();
    setBusy(false);
    if (res.ok) setMicOn(true);
    else setMicError(res.error ?? 'Microphone unavailable');
  };

  return (
    <div className="fsc-audioviz" style={{ width: '100%', height: '100%', position: 'relative' }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} aria-hidden="true" />
      {cfg.source === 'mic' && !micOn ? (
        <div className="fsc-audio-overlay">
          <button type="button" className="fsc-audio-enable" onClick={requestMic} disabled={busy}>
            {busy ? 'Requesting microphone…' : 'Enable microphone'}
          </button>
          {micError ? <span className="fsc-audio-error">Microphone unavailable · using demo signal</span> : null}
        </div>
      ) : null}
    </div>
  );
});
