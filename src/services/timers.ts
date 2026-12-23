/**
 * Monotonic utility timers: stopwatch, countdown, pomodoro.
 * Elapsed time is always computed from performance.now() — never accumulated from intervals.
 */
import { useSyncExternalStore } from 'react';
import type { TimerSnapshot } from '../schema/types';
import { sanitizeTimerSnapshot } from './backups';

export const mono = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export type PomodoroPhase = 'work' | 'short' | 'long';

export interface StopwatchState {
  running: boolean;
  startedAt: number; // mono ms when current run began
  elapsed: number; // ms accumulated while paused
  laps: { index: number; total: number; split: number }[];
}

export interface CountdownState {
  durationMs: number;
  running: boolean;
  endAt: number; // mono ms
  remaining: number; // ms when paused/not running
  finished: boolean;
}

export interface PomodoroState {
  workMin: number;
  shortMin: number;
  longMin: number;
  intervals: number;
  phase: PomodoroPhase;
  running: boolean;
  endAt: number;
  remaining: number;
  completed: number; // finished work sessions
  finished: boolean;
}

export interface UtilityState {
  stopwatch: StopwatchState;
  countdown: CountdownState;
  pomodoro: PomodoroState;
}

export type UtilityEvent = { kind: 'countdown-done' } | { kind: 'pomodoro-done'; phase: PomodoroPhase };

type Listener = () => void;

class UtilityStore {
  private state: UtilityState = {
    stopwatch: { running: false, startedAt: 0, elapsed: 0, laps: [] },
    countdown: { durationMs: 5 * 60000, running: false, endAt: 0, remaining: 5 * 60000, finished: false },
    pomodoro: { workMin: 25, shortMin: 5, longMin: 15, intervals: 4, phase: 'work', running: false, endAt: 0, remaining: 25 * 60000, completed: 0, finished: false },
  };
  private listeners = new Set<Listener>();
  private eventListeners = new Set<(e: UtilityEvent) => void>();

  subscribe = (cb: Listener) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.state;
  onEvent = (cb: (e: UtilityEvent) => void) => {
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  };
  private emit(e: UtilityEvent) {
    this.eventListeners.forEach((cb) => {
      try { cb(e); } catch (err) { console.error(err); }
    });
  }
  private set(patch: Partial<UtilityState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((cb) => cb());
  }

  /* ----- Stopwatch ----- */
  stopwatchElapsed(now = mono()): number {
    const s = this.state.stopwatch;
    return s.running ? s.elapsed + Math.max(0, now - s.startedAt) : s.elapsed;
  }
  swStart() {
    const s = this.state.stopwatch;
    if (s.running) return;
    this.set({ stopwatch: { ...s, running: true, startedAt: mono() } });
  }
  swPause() {
    const s = this.state.stopwatch;
    if (!s.running) return;
    this.set({ stopwatch: { ...s, running: false, elapsed: this.stopwatchElapsed() } });
  }
  swToggle() {
    if (this.state.stopwatch.running) this.swPause();
    else this.swStart();
  }
  swReset() {
    this.set({ stopwatch: { running: false, startedAt: 0, elapsed: 0, laps: [] } });
  }
  swLap() {
    const s = this.state.stopwatch;
    if (!s.running) return;
    const total = this.stopwatchElapsed();
    const prevTotal = s.laps.length ? s.laps[s.laps.length - 1].total : 0;
    const laps = [...s.laps, { index: s.laps.length + 1, total, split: total - prevTotal }];
    this.set({ stopwatch: { ...s, laps } });
  }

  /* ----- Countdown ----- */
  countdownRemaining(now = mono()): number {
    const c = this.state.countdown;
    if (!c.running) return c.remaining;
    return Math.max(0, c.endAt - now);
  }
  cdSetDuration(ms: number, keepRunning = false) {
    const c = this.state.countdown;
    const durationMs = Math.max(1000, Math.min(ms, 359999000));
    if (keepRunning && c.running) {
      this.set({ countdown: { ...c, durationMs, endAt: mono() + Math.min(durationMs, this.countdownRemaining()) } });
    } else {
      this.set({ countdown: { ...c, durationMs, running: false, remaining: durationMs, finished: false } });
    }
  }
  cdStart() {
    const c = this.state.countdown;
    if (c.running) return;
    const remaining = c.remaining <= 0 ? c.durationMs : c.remaining;
    this.set({ countdown: { ...c, running: true, endAt: mono() + remaining, finished: false } });
  }
  cdPause() {
    const c = this.state.countdown;
    if (!c.running) return;
    this.set({ countdown: { ...c, running: false, remaining: this.countdownRemaining() } });
  }
  cdToggle() {
    this.state.countdown.running ? this.cdPause() : this.cdStart();
  }
  cdReset() {
    const c = this.state.countdown;
    this.set({ countdown: { ...c, running: false, remaining: c.durationMs, finished: false } });
  }

  /* ----- Pomodoro ----- */
  private phaseMs(p: PomodoroState, phase: PomodoroPhase): number {
    const min = phase === 'work' ? p.workMin : phase === 'short' ? p.shortMin : p.longMin;
    return Math.max(0.1, min) * 60000;
  }
  pomodoroRemaining(now = mono()): number {
    const p = this.state.pomodoro;
    return p.running ? Math.max(0, p.endAt - now) : p.remaining;
  }
  pomoConfig(patch: Partial<Pick<PomodoroState, 'workMin' | 'shortMin' | 'longMin' | 'intervals'>>) {
    const p = this.state.pomodoro;
    const next = { ...p, ...patch };
    if (!p.running) next.remaining = this.phaseMs(next, next.phase);
    this.set({ pomodoro: next });
  }
  pomoStart() {
    const p = this.state.pomodoro;
    if (p.running) return;
    const remaining = p.remaining <= 0 ? this.phaseMs(p, p.phase) : p.remaining;
    this.set({ pomodoro: { ...p, running: true, endAt: mono() + remaining, finished: false } });
  }
  pomoPause() {
    const p = this.state.pomodoro;
    if (!p.running) return;
    this.set({ pomodoro: { ...p, running: false, remaining: this.pomodoroRemaining() } });
  }
  pomoToggle() {
    this.state.pomodoro.running ? this.pomoPause() : this.pomoStart();
  }
  pomoReset() {
    const p = this.state.pomodoro;
    this.set({ pomodoro: { ...p, running: false, phase: 'work', remaining: this.phaseMs(p, 'work'), completed: 0, finished: false } });
  }
  pomoSkip() {
    this.advancePomodoro(false);
  }
  private advancePomodoro(emit: boolean) {
    const p = this.state.pomodoro;
    let next: PomodoroPhase;
    let completed = p.completed;
    if (p.phase === 'work') {
      completed = p.completed + 1;
      next = completed % Math.max(1, p.intervals) === 0 ? 'long' : 'short';
    } else {
      next = 'work';
    }
    const phaseMs = this.phaseMs(p, next);
    if (emit) this.emit({ kind: 'pomodoro-done', phase: p.phase });
    this.set({ pomodoro: { ...p, phase: next, running: true, endAt: mono() + phaseMs, remaining: phaseMs, completed, finished: false } });
  }

  /** Snapshot for a full backup: settings, elapsed time, laps and completed focus sessions. */
  snapshot(): TimerSnapshot {
    const s = this.state;
    return {
      stopwatch: { elapsed: s.stopwatch.elapsed, laps: s.stopwatch.laps.map((l) => ({ ...l })) },
      countdown: { durationMs: s.countdown.durationMs },
      pomodoro: {
        workMin: s.pomodoro.workMin,
        shortMin: s.pomodoro.shortMin,
        longMin: s.pomodoro.longMin,
        intervals: s.pomodoro.intervals,
        completed: s.pomodoro.completed,
      },
    };
  }

  /** Put timers back to a saved or restored snapshot. Running timers stop safely. */
  restoreSnapshot(raw: unknown): void {
    const snap = sanitizeTimerSnapshot(raw);
    const p = this.state.pomodoro;
    this.set({
      stopwatch: { running: false, startedAt: 0, elapsed: snap.stopwatch.elapsed, laps: snap.stopwatch.laps },
      countdown: { durationMs: snap.countdown.durationMs, running: false, endAt: 0, remaining: snap.countdown.durationMs, finished: false },
      pomodoro: {
        workMin: snap.pomodoro.workMin,
        shortMin: snap.pomodoro.shortMin,
        longMin: snap.pomodoro.longMin,
        intervals: snap.pomodoro.intervals,
        phase: 'work',
        running: false,
        endAt: 0,
        remaining: snap.pomodoro.workMin * 60000,
        completed: snap.pomodoro.completed,
        finished: false,
      },
    });
    void p;
  }

  /** Call from a UI ticker. Transitions phases when time is up. */
  tick() {
    const now = mono();
    const c = this.state.countdown;
    if (c.running && c.endAt - now <= 0) {
      this.set({ countdown: { ...c, running: false, remaining: 0, finished: true } });
      this.emit({ kind: 'countdown-done' });
    }
    const p = this.state.pomodoro;
    if (p.running && p.endAt - now <= 0) {
      this.advancePomodoro(true);
    }
  }
}

export const utilities = new UtilityStore();

export function useUtilities(): UtilityState {
  return useSyncExternalStore(utilities.subscribe, utilities.getSnapshot, utilities.getSnapshot);
}

export function useNowWhile(active: boolean, intervalMs = 50): number {
  const [, force] = useTickState(active, intervalMs);
  return mono() + force * 0;
}

import { timeService } from '../clock/time';
import { useEffect, useState } from 'react';

/** Re-render at a cadence from the shared time service while `active` is true. */
export function useTickState(active: boolean, intervalMs = 250): [number, number] {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    return timeService.subscribe(() => setTick((t) => (t + 1) % 1e9), intervalMs);
  }, [active, intervalMs]);
  return [tick, tick];
}
