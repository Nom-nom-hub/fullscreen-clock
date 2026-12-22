/**
 * Performance monitoring: an on-demand frame sampler and a tiny external store.
 * The requestAnimationFrame loop runs only while at least one component subscribes.
 */
import { useSyncExternalStore } from 'react';

export interface PerfSummary {
  fps: number;
  avgFrameMs: number;
  worstFrameMs: number;
  longFrames: number; // frames slower than 34 ms (below ~30 fps)
}

export function summarizeFrames(deltas: number[]): PerfSummary {
  let sum = 0;
  let count = 0;
  let worst = 0;
  let long = 0;
  for (const d of deltas) {
    if (typeof d !== 'number' || !Number.isFinite(d) || d <= 0) continue;
    sum += d;
    count++;
    if (d > worst) worst = d;
    if (d > 34) long++;
  }
  if (count === 0) return { fps: 0, avgFrameMs: 0, worstFrameMs: 0, longFrames: 0 };
  const avg = sum / count;
  return {
    fps: Math.round((1000 / avg) * 10) / 10,
    avgFrameMs: Math.round(avg * 10) / 10,
    worstFrameMs: Math.round(worst * 10) / 10,
    longFrames: long,
  };
}

export interface PerfSnapshot extends PerfSummary {
  heapMb: number | null;
  domNodes: number;
  updatedAt: number;
}

const initial: PerfSnapshot = { fps: 0, avgFrameMs: 0, worstFrameMs: 0, longFrames: 0, heapMb: null, domNodes: 0, updatedAt: 0 };
let snapshot: PerfSnapshot = initial;
const listeners = new Set<() => void>();

let running = false;
let rafId = 0;
let lastFrame = 0;
let lastPublish = 0;
let deltas: number[] = [];

function readHeapMb(): number | null {
  try {
    const m = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
    if (m && typeof m.usedJSHeapSize === 'number' && Number.isFinite(m.usedJSHeapSize)) {
      return Math.round((m.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
    }
  } catch {
    /* not available */
  }
  return null;
}

function publish(now: number): void {
  const domNodes = typeof document !== 'undefined' ? document.getElementsByTagName('*').length : 0;
  snapshot = { ...summarizeFrames(deltas), heapMb: readHeapMb(), domNodes, updatedAt: Date.now() };
  deltas = [];
  lastPublish = now;
  listeners.forEach((cb) => {
    try {
      cb();
    } catch (e) {
      console.warn('perf listener failed', e);
    }
  });
}

function frame(t: number): void {
  if (!running) return;
  if (lastFrame) {
    const d = t - lastFrame;
    // Ignore resume gaps: a real frame interval is well under 2 s.
    if (d > 0 && d < 2000) deltas.push(d);
  }
  lastFrame = t;
  if (!lastPublish) lastPublish = t;
  if (t - lastPublish >= 500) publish(t);
  rafId = window.requestAnimationFrame(frame);
}

function ensureRunning(): void {
  if (running || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  running = true;
  lastFrame = 0;
  lastPublish = 0;
  deltas = [];
  rafId = window.requestAnimationFrame(frame);
}

function stopRunning(): void {
  running = false;
  if (rafId) window.cancelAnimationFrame(rafId);
  rafId = 0;
  lastFrame = 0;
  deltas = [];
}

function onVisibility(): void {
  if (typeof document === 'undefined') return;
  if (document.visibilityState === 'hidden') {
    stopRunning();
  } else if (listeners.size > 0) {
    ensureRunning();
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', onVisibility);
}

/** Forget the collected frames (for example after sleep/resume) and start a fresh sample window. */
export function perfResync(): void {
  deltas = [];
  lastFrame = 0;
  lastPublish = 0;
  if (listeners.size > 0) ensureRunning();
}

export function subscribePerf(cb: () => void): () => void {
  listeners.add(cb);
  ensureRunning();
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) stopRunning();
  };
}

export function getPerfSnapshot(): PerfSnapshot {
  return snapshot;
}

/** Live performance metrics for a component. Starts sampling on first use. */
export function usePerfMetrics(): PerfSnapshot {
  return useSyncExternalStore(subscribePerf, getPerfSnapshot, getPerfSnapshot);
}
