import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, defaultSettings } from '../src/schema/defaults';
import type { Settings } from '../src/schema/types';
import { getZonedParts } from '../src/clock/time';
import { binaryTime, digitalTokens, englishWordGrid, timeInWords } from '../src/clock/format';
import { AnalogClock } from '../src/clock/renderers/AnalogClock';
import { BinaryClock } from '../src/clock/renderers/BinaryClock';
import { DigitalClock } from '../src/clock/renderers/DigitalClock';
import { FlipClock } from '../src/clock/renderers/FlipClock';
import { WordClock } from '../src/clock/renderers/WordClock';
import { TimezoneClockView } from '../src/clock/elements/DateTimeViews';
import { WidgetView, minutesToClock } from '../src/clock/elements/AmbientViews';

function settingsWith(cycle: '12h' | '24h'): Settings {
  const s = defaultSettings();
  s.time.hourCycle = cycle;
  return s;
}

const PERIOD_RE = /fsc-(?:ampm|flip-period|binary-period|word-period)/;

describe('12-hour mode in every clock renderer', () => {
  it('digital tokens: 12h gives a 1..12 hour and a period; midnight and noon are 12', () => {
    const afternoon = getZonedParts(Date.UTC(2026, 0, 2, 15, 4, 5), 'UTC');
    expect(digitalTokens(afternoon, '12h', { leadingZero: true })).toMatchObject({ hour: '03', ampm: 'PM', use24: false });
    expect(digitalTokens(afternoon, '12h', { leadingZero: false }).hour).toBe('3');
    const midnight = getZonedParts(Date.UTC(2026, 0, 2, 0, 4, 5), 'UTC');
    expect(digitalTokens(midnight, '12h')).toMatchObject({ hour: '12', ampm: 'AM' });
    const noon = getZonedParts(Date.UTC(2026, 0, 2, 12, 4, 5), 'UTC');
    expect(digitalTokens(noon, '12h')).toMatchObject({ hour: '12', ampm: 'PM' });
    expect(digitalTokens(afternoon, '24h')).toMatchObject({ hour: '15', use24: true });
  });

  it('binary time: 12h encodes 1..12, 24h keeps 0..23', () => {
    const p = getZonedParts(Date.UTC(2026, 0, 2, 15, 4, 5), 'UTC');
    const bcd12 = binaryTime(p, false, 'bcd', '12h');
    expect(bcd12[0].value).toBe(0);
    expect(bcd12[1].value).toBe(3);
    expect(bcd12[1].bits).toEqual([false, false, true, true]); // 3 = 0011
    const bcd24 = binaryTime(p, false, 'bcd', '24h');
    expect([bcd24[0].value, bcd24[1].value]).toEqual([1, 5]);
    const rows12 = binaryTime(p, false, 'binary-5', '12h');
    expect(rows12[0].value).toBe(3);
    const rows24 = binaryTime(p, false, 'binary-5', '24h');
    expect(rows24[0].value).toBe(15);
    const midnight = getZonedParts(Date.UTC(2026, 0, 2, 0, 4, 5), 'UTC');
    expect(binaryTime(midnight, false, 'bcd', '12h')[1].value).toBe(2); // 12 -> 1|2
    expect(binaryTime(midnight, false, 'bcd', '12h')[0].value).toBe(1);
    const noon = getZonedParts(Date.UTC(2026, 0, 2, 12, 4, 5), 'UTC');
    expect(binaryTime(noon, false, 'binary-5', '12h')[0].value).toBe(12);
  });

  it('English word phrases: 12h uses the 12-hour hour, 24h uses the 24-hour hour', () => {
    expect(timeInWords('en', 14, 5, '12h').text).toBe('It is five past two');
    expect(timeInWords('en', 14, 5, '24h').text).toBe('It is fourteen oh five');
    expect(timeInWords('en', 14, 0, '24h').text).toBe('It is fourteen hundred');
    expect(timeInWords('en', 21, 0, '24h').text).toBe('It is twenty one hundred');
    expect(timeInWords('en', 14, 10, '24h').text).toBe('It is ten past fourteen');
    expect(timeInWords('en', 14, 30, '24h').text).toBe('It is half past fourteen');
    expect(timeInWords('en', 20, 45, '24h').text).toBe('It is quarter to twenty one');
    expect(timeInWords('en', 8, 30, '12h').text).toBe('It is half past eight');
    expect(timeInWords('de', 14, 5, '24h').text).toContain('vierzehn');
  });

  it('English letter grid: AM/PM letters light in 12h and stay dark in 24h', () => {
    const am = englishWordGrid(10, 8, '12h');
    expect(am.period).toBe('AM');
    expect(am.active.has('0-7')).toBe(true);
    const pm = englishWordGrid(22, 8, '12h');
    expect(pm.period).toBe('PM');
    expect(pm.active.has('0-9')).toBe(true);
    const twentyFour = englishWordGrid(22, 8, '24h');
    expect(twentyFour.period).toBe('24');
    expect(twentyFour.active.has('0-9')).toBe(false);
    expect(twentyFour.active.has('0-7')).toBe(false);
  });

  it('DigitalClock shows AM/PM in 12h and never in 24h', () => {
    const el = createElement('digital-clock', { hourCycle: 'inherit' });
    const h12 = renderToStaticMarkup(<DigitalClock el={el} settings={settingsWith('12h')} />);
    const h24 = renderToStaticMarkup(<DigitalClock el={el} settings={settingsWith('24h')} />);
    expect(h12).toMatch(/class="fsc-ampm"[^>]*>(AM|PM)</);
    expect(h12).not.toContain('class="fsc-ampm" style="color:undefined"');
    expect(h24).not.toContain('fsc-ampm');
  });

  it('FlipClock adds a split-flap AM/PM card in 12h; 24h layout has no extra card', () => {
    const el = createElement('flip-clock', { hourCycle: 'inherit', showSeconds: false });
    const h12 = renderToStaticMarkup(<FlipClock el={el} settings={settingsWith('12h')} />);
    const h24 = renderToStaticMarkup(<FlipClock el={el} settings={settingsWith('24h')} />);
    expect(h12).toContain('fsc-flip-period');
    expect(h12).toMatch(/>\s*(AM|PM)\s*</);
    expect(h24).not.toContain('fsc-flip-period');
    expect((h24.match(/class="flip-card[ "]/g) ?? []).length).toBe(4); // 2 hour digits + 2 minute digits
    expect((h12.match(/class="flip-card[ "]/g) ?? []).length).toBe(5); // plus the AM/PM card
  });

  it('World Clock shows AM/PM in 12h, none in 24h, and its date line has no time or period', () => {
    const el = createElement('timezone-clock', { hourCycle: 'inherit', showDate: true });
    const h12 = renderToStaticMarkup(<TimezoneClockView el={el} settings={settingsWith('12h')} />);
    const h24 = renderToStaticMarkup(<TimezoneClockView el={el} settings={settingsWith('24h')} />);
    expect(h12).toMatch(/class="fsc-ampm"[^>]*>(AM|PM)</);
    expect(h24).not.toContain('fsc-ampm');
    const dateLine = h12.match(/class="fsc-world-date"[^>]*>([^<]*)</)?.[1] ?? '';
    expect(dateLine.length).toBeGreaterThan(0);
    expect(dateLine).not.toMatch(/AM|PM|:/);
  });

  it('BinaryClock encodes 12h hours and shows an AM/PM label in 12h only', () => {
    for (const representation of ['bcd', 'binary-5', 'binary-6']) {
      const el = createElement('binary-clock', { hourCycle: 'inherit', representation, showLabels: true });
      const h12 = renderToStaticMarkup(<BinaryClock el={el} settings={settingsWith('12h')} />);
      const h24 = renderToStaticMarkup(<BinaryClock el={el} settings={settingsWith('24h')} />);
      expect(h12, representation).toMatch(/class="fsc-binary-label fsc-binary-period">(AM|PM)</);
      expect(h24, representation).not.toContain('fsc-binary-period');
      expect((h12.match(/fsc-binary-dot/g) ?? []).length).toBe((h24.match(/fsc-binary-dot/g) ?? []).length);
    }
  });

  it('WordClock follows the app hour cycle and shows AM/PM in 12h only', () => {
    const phrase = createElement('word-clock', { language: 'en', display: 'phrase', mode: 'inherit' });
    const p12 = renderToStaticMarkup(<WordClock el={phrase} settings={settingsWith('12h')} />);
    const p24 = renderToStaticMarkup(<WordClock el={phrase} settings={settingsWith('24h')} />);
    expect(p12).toMatch(/class="fsc-word fsc-word-period"[^>]*>(AM|PM)</);
    expect(p24).not.toContain('fsc-word-period');
    expect(p24).not.toMatch(/>\s*(AM|PM)\s*</);

    const grid = createElement('word-clock', { language: 'en', display: 'grid', mode: 'inherit' });
    const g12 = renderToStaticMarkup(<WordClock el={grid} settings={settingsWith('12h')} />);
    const g24 = renderToStaticMarkup(<WordClock el={grid} settings={settingsWith('24h')} />);
    expect(g12).toContain('fsc-wordgrid');
    expect(g12).toMatch(/aria-label="[^"]* (AM|PM)"/);
    // The letter grid is 12-hour only; in 24h the clock speaks the phrase, without a period.
    expect(g24).not.toContain('fsc-wordgrid');
    expect(g24).toContain('fsc-wordclock');
    expect(g24).not.toContain('fsc-word-period');

    const german = createElement('word-clock', { language: 'de', display: 'phrase', mode: 'inherit' });
    const de12 = renderToStaticMarkup(<WordClock el={german} settings={settingsWith('12h')} />);
    const de24 = renderToStaticMarkup(<WordClock el={german} settings={settingsWith('24h')} />);
    expect(de12).toMatch(/class="fsc-word fsc-word-period"[^>]*>(AM|PM)</);
    expect(de24).not.toContain('fsc-word-period');

    // An explicit element choice still wins over the app setting.
    const fixed24 = createElement('word-clock', { language: 'en', display: 'phrase', mode: '24h' });
    expect(renderToStaticMarkup(<WordClock el={fixed24} settings={settingsWith('12h')} />)).not.toContain('fsc-word-period');
  });

  it('AnalogClock AM/PM indicator is Auto / On / Off; Auto follows the app hour cycle', () => {
    const auto = createElement('analog-clock', { periodIndicator: 'auto' });
    expect(renderToStaticMarkup(<AnalogClock el={auto} settings={settingsWith('12h')} />)).toMatch(/>\s*(AM|PM)\s*</);
    expect(renderToStaticMarkup(<AnalogClock el={auto} settings={settingsWith('24h')} />)).not.toMatch(/>\s*(AM|PM)\s*</);
    const fallback = createElement('analog-clock');
    expect(renderToStaticMarkup(<AnalogClock el={fallback} settings={settingsWith('12h')} />)).toMatch(/>\s*(AM|PM)\s*</);
    expect(renderToStaticMarkup(<AnalogClock el={fallback} settings={settingsWith('24h')} />)).not.toMatch(/>\s*(AM|PM)\s*</);
    const on = createElement('analog-clock', { periodIndicator: 'on' });
    expect(renderToStaticMarkup(<AnalogClock el={on} settings={settingsWith('12h')} />)).toMatch(/>\s*(AM|PM)\s*</);
    expect(renderToStaticMarkup(<AnalogClock el={on} settings={settingsWith('24h')} />)).toMatch(/>\s*(AM|PM)\s*</);
    const off = createElement('analog-clock', { periodIndicator: 'off' });
    expect(renderToStaticMarkup(<AnalogClock el={off} settings={settingsWith('12h')} />)).not.toMatch(/>\s*(AM|PM)\s*</);
    expect(renderToStaticMarkup(<AnalogClock el={off} settings={settingsWith('24h')} />)).not.toMatch(/>\s*(AM|PM)\s*</);
    // Legacy boolean from the 1.3.2 cycle: true means On.
    expect(renderToStaticMarkup(<AnalogClock el={createElement('analog-clock', { showPeriod: true })} settings={settingsWith('24h')} />)).toMatch(/>\s*(AM|PM)\s*</);
  });

  it('Ambient sun-arc times carry AM/PM in 12h and none in 24h', () => {
    const el = createElement('widget', { widget: 'sun-arc', showLabel: true });
    const h12 = renderToStaticMarkup(<WidgetView el={el} settings={settingsWith('12h')} />);
    const h24 = renderToStaticMarkup(<WidgetView el={el} settings={settingsWith('24h')} />);
    expect(h12).toMatch(/(AM|PM)</);
    expect(h24).not.toMatch(/(AM|PM)</);
    expect(minutesToClock(390, settingsWith('12h'))).toBe('6:30 AM');
    expect(minutesToClock(390, settingsWith('24h'))).toBe('06:30');
    expect(minutesToClock(1110, settingsWith('12h'))).toBe('6:30 PM');
    expect(minutesToClock(null, settingsWith('12h'))).toBe('--:--');
  });

  it('keeps every renderer markup free of a stray period class in 24h', () => {
    const settings = settingsWith('24h');
    const html = [
      renderToStaticMarkup(<DigitalClock el={createElement('digital-clock')} settings={settings} />),
      renderToStaticMarkup(<FlipClock el={createElement('flip-clock')} settings={settings} />),
      renderToStaticMarkup(<TimezoneClockView el={createElement('timezone-clock')} settings={settings} />),
      renderToStaticMarkup(<BinaryClock el={createElement('binary-clock')} settings={settings} />),
      renderToStaticMarkup(<WordClock el={createElement('word-clock')} settings={settings} />),
      renderToStaticMarkup(<AnalogClock el={createElement('analog-clock')} settings={settings} />),
    ].join('\n');
    expect(html).not.toMatch(PERIOD_RE);
  });
});
