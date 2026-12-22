/** Notifications: native (Tauri) → browser Notification → in-app toast. Always local. */

export interface ToastEvent {
  title: string;
  body?: string;
  tone?: 'info' | 'success' | 'warn' | 'error';
  action?: { label: string; run: () => void };
}

type ToastListener = (t: ToastEvent) => void;
const toastListeners = new Set<ToastListener>();

export function onToast(cb: ToastListener): () => void {
  toastListeners.add(cb);
  return () => toastListeners.delete(cb);
}

export function toast(t: ToastEvent) {
  if (typeof window === 'undefined') return;
  window.setTimeout(() => {
    toastListeners.forEach((cb) => {
      try { cb(t); } catch (e) { console.error(e); }
    });
  }, 0);
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isTauri()) return true;
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

export async function notify(title: string, body = ''): Promise<void> {
  toast({ title, body, tone: 'info' });
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('notify', { title, body });
      return;
    } catch (e) {
      console.warn('native notification failed', e);
    }
  }
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body, icon: '/favicon.svg' });
    }
  } catch {
    /* ignore */
  }
}

/* ---------- Alarm sound (WebAudio, no assets) ---------- */

let audioCtx: AudioContext | null = null;

export function playAlarmSound(kind: 'chime' | 'beep' | 'none' = 'chime') {
  if (kind === 'none' || typeof window === 'undefined') return;
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx = audioCtx || new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const notes = kind === 'chime' ? [523.25, 659.25, 783.99, 1046.5] : [880, 880, 880];
    notes.forEach((f, i) => {
      const t = audioCtx!.currentTime + i * (kind === 'chime' ? 0.18 : 0.22);
      const osc = audioCtx!.createOscillator();
      const gain = audioCtx!.createGain();
      osc.type = kind === 'chime' ? 'sine' : 'square';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(kind === 'chime' ? 0.22 : 0.08, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      osc.connect(gain).connect(audioCtx!.destination);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  } catch {
    /* audio blocked */
  }
}
