import { useEffect, useState } from 'react';

/** Current time, updated just after each minute boundary so day/night changes apply once per minute. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: number | null = null;
    const schedule = () => {
      const current = Date.now();
      setNow(current);
      const delay = 60_000 - (current % 60_000) + 200;
      timer = window.setTimeout(schedule, delay);
    };
    timer = window.setTimeout(schedule, 60_000 - (Date.now() % 60_000) + 200);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);
  return now;
}
