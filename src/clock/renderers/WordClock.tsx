import { memo } from 'react';
import type { DesignElement, Settings } from '../../schema/types';
import { WORD_GRID_ROWS, digitalTokens, englishWordGrid, timeInWords, type HourCycle, type WordLanguage } from '../format';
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
  // Word clock hour cycle: an explicit 12h/24h value wins; anything else follows the app setting.
  const cycle: HourCycle = cfg.mode === '12h' || cfg.mode === '24h' ? cfg.mode : settings.time.hourCycle;
  // The English letter grid is a 12-hour word matrix (it has an AM/PM row). In 24-hour mode the
  // clock speaks the 24-hour phrase instead.
  const grid = cfg.display === 'grid' && lang === 'en' && cycle === '12h';
  // Word times round to five minutes; tick at each minute boundary.
  const now = useTimeTick(60000);
  const parts = getZonedParts(now, cfg.timezone);
  const highlight = cfg.highlightColor || '#ffb86b';
  const inactive = cfg.inactiveColor || 'rgba(255,255,255,0.18)';
  const period = digitalTokens(parts, cycle).ampm;

  if (grid) {
    const { active } = englishWordGrid(parts.hour, parts.minute, '12h');
    const gridFont = Math.min(el.style.fontSize, el.size.width / 12.6, el.size.height / 11.2);
    return (
      <div className="fsc-wordgrid" style={{ fontSize: gridFont, color: inactive }} role="img" aria-label={`${timeInWords(lang, parts.hour, parts.minute, '12h').text} ${period}`}>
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

  const wt = timeInWords(lang, parts.hour, parts.minute, cycle);
  const words = wt.text.split(' ');
  const activeSet = new Set(wt.activeWords.map((w) => w.toLowerCase()));
  const highlightAll = el.style.colorGradient !== null;
  const showPeriod = cycle === '12h';
  return (
    <div className="fsc-wordclock" style={{ textTransform: cfg.uppercase ? 'uppercase' : 'none' }} role="img" aria-label={showPeriod ? `${wt.text} ${period}` : wt.text}>
      {words.map((w, i) => {
        const key = w.toLowerCase().replace(/[^a-zà-ÿ’']/gi, '');
        const on = activeSet.has(w.toLowerCase()) || activeSet.has(key) || highlightAll;
        return (
          <span key={i} className="fsc-word" style={{ color: on ? highlight : undefined, opacity: on ? 1 : undefined }}>
            {w}
          </span>
        );
      })}
      {showPeriod ? (
        <span className="fsc-word fsc-word-period" style={{ color: highlight }}>
          {period}
        </span>
      ) : null}
    </div>
  );
});
