import { useEffect, useState } from 'react';
import { msUntilMinuteBoundary } from './dayNight';

/** Current time, updated just after each minute boundary so day/night changes apply once per minute. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: number | null = null;
    const arm = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
      const current = Date.now();
      timer = window.setTimeout(() => {
        setNow(Date.now());
        arm();
      }, msUntilMinuteBoundary(current) + 200);
    };
    const bump = () => {
      setNow(Date.now());
      arm();
    };
    setNow(Date.now());
    arm();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') bump();
    };
    window.addEventListener('fsc:resume', bump);
    window.addEventListener('focus', bump);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener('fsc:resume', bump);
      window.removeEventListener('focus', bump);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  return now;
}
