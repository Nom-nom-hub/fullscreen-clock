import { useEffect, useState } from 'react';
import { msUntilMinuteBoundary } from './dayNight';

/** Current time, updated just after each minute boundary so day/night changes apply once per minute. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: number | null = null;
    const schedule = () => {
      const current = Date.now();
      setNow(current);
      timer = window.setTimeout(schedule, msUntilMinuteBoundary(current) + 200);
    };
    timer = window.setTimeout(schedule, msUntilMinuteBoundary(Date.now()) + 200);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);
  return now;
}
