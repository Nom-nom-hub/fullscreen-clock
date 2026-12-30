import { useEffect } from 'react';

/**
 * Shown while the lazy Clock Mode chunk loads. It lives in the eager bundle, so
 * Esc and leaving browser fullscreen still exit clock mode before ClockMode mounts.
 */
export function ClockLoading({ onExit, message = 'Loading clock…' }: { onExit: () => void; message?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onExit();
    };
    const onFs = () => {
      if (typeof document !== 'undefined' && !document.fullscreenElement) onExit();
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, [onExit]);
  return (
    <div className="clock-mode clock-loading" style={{ display: 'grid', placeItems: 'center' }} role="status" aria-live="polite">
      <div className="clock-fallback">{message} Press Esc to exit.</div>
    </div>
  );
}
