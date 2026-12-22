/** Audio helpers and a small microphone engine for audio-reactive visualizations. Pure helpers first. */

export interface AudioFrame {
  /** Normalized frequency bars, 0..1. */
  bands: number[];
  /** Normalized waveform points, -1..1. */
  wave: number[];
  /** Overall loudness, 0..1. */
  level: number;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

/** Average frequency bins into `bars` normalized values. */
export function bandsFromFrequencyData(data: Uint8Array | ArrayLike<number>, bars: number, sensitivity = 1, mirror = true): number[] {
  const count = Math.max(2, Math.min(128, Math.round(bars)));
  const len = data && data.length ? data.length : 0;
  if (!len) return new Array(count).fill(0);
  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * len) / count);
    const end = Math.max(start + 1, Math.floor(((i + 1) * len) / count));
    let sum = 0;
    for (let j = start; j < end && j < len; j++) sum += data[j] ?? 0;
    const avg = sum / Math.max(1, end - start) / 255;
    // Low bins carry most energy; a gentle curve keeps bars readable.
    raw.push(clamp01(Math.pow(avg * Math.max(0.1, sensitivity), 0.85)));
  }
  if (!mirror) return raw;
  // Symmetric around the center: out[i] = out[count - 1 - i].
  return raw.map((_, i) => raw[Math.min(i, count - 1 - i)]);
}

/** Down-sample a time-domain buffer to `points` values in -1..1. */
export function waveformPoints(data: Uint8Array | ArrayLike<number>, points: number): number[] {
  const count = Math.max(2, Math.min(256, Math.round(points)));
  const len = data && data.length ? data.length : 0;
  if (!len) return new Array(count).fill(0);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.min(len - 1, Math.floor((i * len) / count));
    out.push(Math.max(-1, Math.min(1, ((data[idx] ?? 128) - 128) / 128)));
  }
  return out;
}

/** Peak level of a time-domain buffer, 0..1. */
export function peakLevel(data: Uint8Array | ArrayLike<number>): number {
  const len = data && data.length ? data.length : 0;
  if (!len) return 0;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const d = Math.abs((data[i] ?? 128) - 128) / 128;
    if (d > peak) peak = d;
  }
  return clamp01(peak);
}

/* ---------- Microphone engine ---------- */

type Listener = (frame: AudioFrame) => void;

const listeners = new Set<Listener>();
let audioCtx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let stream: MediaStream | null = null;
let rafId: number | null = null;
let freqBuf: Uint8Array<ArrayBuffer> | null = null;
let timeBuf: Uint8Array<ArrayBuffer> | null = null;

function emit() {
  if (!analyser || !freqBuf || !timeBuf) return;
  analyser.getByteFrequencyData(freqBuf);
  analyser.getByteTimeDomainData(timeBuf);
  const bands = bandsFromFrequencyData(freqBuf, 32, 1.15, true);
  const wave = waveformPoints(timeBuf, 48);
  const level = peakLevel(timeBuf);
  const frame: AudioFrame = { bands, wave, level };
  listeners.forEach((cb) => {
    try {
      cb(frame);
    } catch {
      /* a broken visualizer must not stop the audio loop */
    }
  });
}

function loop() {
  emit();
  rafId = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(loop) : null;
}

function startLoop() {
  if (rafId !== null) return;
  rafId = typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(loop) : null;
}

function stopLoop() {
  if (rafId !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(rafId);
  rafId = null;
}

/** Ask for microphone access and start analysis. Safe to call repeatedly. */
export async function enableMicrophone(): Promise<{ ok: boolean; error?: string }> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return { ok: false, error: 'Microphone is not available in this environment.' };
  }
  try {
    if (!stream) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }
    const Ctor = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return { ok: false, error: 'Audio analysis is not supported.' };
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') await audioCtx.resume().catch(() => undefined);
    if (!analyser) {
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.8;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);
      freqBuf = new Uint8Array(analyser.frequencyBinCount);
      timeBuf = new Uint8Array(analyser.fftSize);
    }
    if (listeners.size > 0) startLoop();
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Microphone access was denied.';
    return { ok: false, error: msg };
  }
}

/** Release the microphone and stop the analysis loop. */
export function disableMicrophone(): void {
  stopLoop();
  if (stream) {
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    });
  }
  stream = null;
  analyser = null;
  freqBuf = null;
  timeBuf = null;
  if (audioCtx) {
    void audioCtx.close().catch(() => undefined);
    audioCtx = null;
  }
}

export function microphoneActive(): boolean {
  return !!analyser && !!stream;
}

/** Subscribe to microphone frames. Starts the analysis loop only while there are listeners. */
export function subscribeAudio(cb: Listener): () => void {
  listeners.add(cb);
  if (microphoneActive()) startLoop();
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) stopLoop();
  };
}
