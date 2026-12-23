import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../schema/types';
import { CARE_TICK_MS, careStatesEqual, resolveCare, type ResolvedCare } from '../services/alwaysOnCare';

export interface UseCareOptions {
  /** Stable display key matching the settings map ('primary' on one display). */
  monitorKey?: string | null;
  monitorId?: number | null;
  enabled?: boolean;
}

/**
 * Live always-on care state for one display.
 * A light 5-second boundary check (not a render loop) updates the state, and wake/resume
 * events re-evaluate it immediately. The returned object keeps identity while nothing visible changed.
 */
export function useCare(settings: Settings, opts: UseCareOptions = {}): ResolvedCare {
  const enabled = opts.enabled !== false;
  const displayKey = opts.monitorKey && opts.monitorKey.trim() ? opts.monitorKey.trim() : 'primary';
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    let timer: number | null = null;
    const bump = () => setNow(Date.now());
    const schedule = () => {
      const current = Date.now();
      const delay = CARE_TICK_MS - (current % CARE_TICK_MS) + 25;
      timer = window.setTimeout(() => {
        bump();
        schedule();
      }, delay);
    };
    schedule();
    const onResume = () => bump();
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') bump();
    };
    window.addEventListener('fsc:resume', onResume);
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('fsc:resume', onResume);
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);

  const next = resolveCare(settings.care, now, {
    displayKey,
    monitorId: opts.monitorId ?? null,
    seedKey: displayKey,
  });
  const cached = useRef<ResolvedCare>(next);
  if (!careStatesEqual(cached.current, next)) cached.current = next;
  return cached.current;
}
