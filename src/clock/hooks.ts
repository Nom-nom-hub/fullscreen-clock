import { useEffect, useState } from 'react';
import { timeService } from './time';

/** Subscribe to the shared time source at a cadence. Returns current epoch ms. */
export function useTimeTick(intervalMs: number, enabled = true): number {
  const [now, setNow] = useState<number>(() => timeService.now());
  useEffect(() => {
    if (!enabled) return;
    return timeService.subscribe((n) => setNow(n), intervalMs);
  }, [intervalMs, enabled]);
  return now;
}

/** Re-render at a cadence while active (for stopwatch / countdown displays). */
export function useActiveTick(active: boolean, intervalMs: number): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    return timeService.subscribe(() => setTick((t) => (t + 1) % 1e9), intervalMs);
  }, [active, intervalMs]);
  return tick;
}
