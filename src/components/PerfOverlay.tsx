import { usePerfMetrics } from '../services/perf';

/**
 * Compact live performance panel. Read-only, never takes pointer input.
 * `onClock` moves it below the clock HUD so it does not cover the clock controls.
 */
export function PerfOverlay({ onClock = false }: { onClock?: boolean }) {
  const m = usePerfMetrics();
  const fps = m.fps > 0 ? m.fps.toFixed(1) : '—';
  const avg = m.avgFrameMs > 0 ? `${m.avgFrameMs.toFixed(1)} ms` : '—';
  const worst = m.worstFrameMs > 0 ? `${m.worstFrameMs.toFixed(1)} ms` : '—';
  return (
    <div className={`fsc-perf-overlay ${onClock ? 'is-clock' : ''}`} role="status" aria-label="Performance monitor" aria-live="off">
      <div className="fsc-perf-title">Performance</div>
      <div className="fsc-perf-row"><span>FPS</span><b>{fps}</b></div>
      <div className="fsc-perf-row"><span>Frame time</span><b>{avg}</b></div>
      <div className="fsc-perf-row"><span>Worst frame</span><b>{worst}</b></div>
      <div className="fsc-perf-row"><span>Slow frames</span><b>{m.longFrames}</b></div>
      <div className="fsc-perf-row"><span>Memory</span><b>{m.heapMb !== null ? `${m.heapMb.toFixed(1)} MB` : 'n/a'}</b></div>
      <div className="fsc-perf-row"><span>DOM nodes</span><b>{m.domNodes}</b></div>
    </div>
  );
}
