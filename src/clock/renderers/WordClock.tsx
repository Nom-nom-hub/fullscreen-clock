import { memo } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { WORD_GRID_ROWS, englishWordGrid, timeInWords, type WordLanguage } from '../format';
import { useTimeTick } from '../hooks';
import { getZonedParts } from '../time';

interface Props {
  el: DesignElement;
  settings: Settings;
}

const LANGS: WordLanguage[] = ['en', 'de', 'es', 'fr', 'it', 'pt'];

export const WordClock = memo(function WordClock({ el, settings }: Props) {
  const cfg = el.config as Record<string, any>;
  const lang: WordLanguage = LANGS.includes(cfg.language) ? cfg.language : 'en';
  const display = cfg.display === 'grid' && lang === 'en' ? 'grid' : 'phrase';
  // Word times round to five minutes; tick at each minute boundary.
  const now = useTimeTick(60000);
  const parts = getZonedParts(now, cfg.timezone);
  const highlight = cfg.highlightColor || '#ffb86b';
  const inactive = cfg.inactiveColor || 'rgba(255,255,255,0.18)';

  if (display === 'grid') {
    const { active } = englishWordGrid(parts.hour, parts.minute);
    const gridFont = Math.min(el.style.fontSize, el.size.width / 12.6, el.size.height / 11.2);
    return (
      <div className="fsc-wordgrid" style={{ fontSize: gridFont, color: inactive }} role="img" aria-label={timeInWords(lang, parts.hour, parts.minute, '12h').text}>
        {WORD_GRID_ROWS.map((row, r) => (
          <div className="fsc-wordgrid-row" key={r}>
            {row.split('').map((ch, c) => {
              const on = active.has(`${r}-${c}`);
              return (
                <span key={c} style={{ color: on ? highlight : inactive, textShadow: on ? `0 0 ${gridFont * 0.5}px ${highlight}` : undefined }}>
                  {ch}
                </span>
              );
            })}
          </div>
        ))}
      </div>
    );
  }

  const wt = timeInWords(lang, parts.hour, parts.minute, cfg.mode === '24h' ? '24h' : '12h');
  const words = wt.text.split(' ');
  const activeSet = new Set(wt.activeWords.map((w) => w.toLowerCase()));
  const highlightAll = el.style.colorGradient !== null;
  return (
    <div className="fsc-wordclock" style={{ textTransform: cfg.uppercase ? 'uppercase' : 'none' }} role="img" aria-label={wt.text}>
      {words.map((w, i) => {
        const key = w.toLowerCase().replace(/[^a-zà-ÿ’']/gi, '');
        const on = activeSet.has(w.toLowerCase()) || activeSet.has(key) || highlightAll;
        return (
          <span key={i} className="fsc-word" style={{ color: on ? highlight : undefined, opacity: on ? 1 : undefined }}>
            {w}
          </span>
        );
      })}
    </div>
  );
});
