/**
 * Clock engine — pure formatting and math. No DOM, no React. Shared by editor and fullscreen.
 */
import { getZonedParts, type ZonedParts } from './time';

export const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);
export const pad3 = (n: number) => String(Math.max(0, Math.min(999, Math.floor(n)))).padStart(3, '0');

export type HourCycle = '12h' | '24h';

export interface DigitalTokens {
  hour: string;
  minute: string;
  second: string;
  ms: string;
  ampm: string;
  hour24: number;
  use24: boolean;
}

export function resolveHourCycle(cycle: string | undefined, fallback: HourCycle): HourCycle {
  return cycle === '12h' || cycle === '24h' ? cycle : fallback;
}

export function digitalTokens(parts: ZonedParts, cycle: HourCycle, opts: { leadingZero?: boolean; showMs?: boolean } = {}): DigitalTokens {
  const h24 = parts.hour;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const use24 = cycle === '24h';
  const hourNum = use24 ? h24 : h12;
  const leading = opts.leadingZero !== false;
  return {
    hour: leading ? pad2(hourNum) : String(hourNum),
    minute: pad2(parts.minute),
    second: pad2(parts.second),
    ms: pad3(parts.ms),
    ampm: h24 < 12 ? 'AM' : 'PM',
    hour24: h24,
    use24,
  };
}

/** Split a time into separator groups for flip clocks: [HH, MM, SS?] */
export function clockGroups(tokens: DigitalTokens, showSeconds: boolean): string[] {
  const groups = [tokens.hour, tokens.minute];
  if (showSeconds) groups.push(tokens.second);
  return groups;
}

/* ---------------------------------- Durations ---------------------------------- */

export function formatStopwatch(ms: number, showMs = true): string {
  const safe = Math.max(0, Math.floor(ms));
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const centis = Math.floor((safe % 1000) / 10);
  const base = `${pad2(minutes)}:${pad2(seconds)}`;
  return showMs ? `${base}.${pad2(centis)}` : base;
}

export function formatCountdown(ms: number, opts: { showHours?: boolean; showDays?: boolean } = {}): { days: string; hours: string; minutes: string; seconds: string; text: string } {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (opts.showDays && days > 0) {
    return { days: String(days), hours: pad2(hours), minutes: pad2(minutes), seconds: pad2(seconds), text: `${days}d ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}` };
  }
  if (opts.showHours) {
    const h = Math.floor(total / 3600);
    return { days: '0', hours: String(h), minutes: pad2(minutes), seconds: pad2(seconds), text: `${h}:${pad2(minutes)}:${pad2(seconds)}` };
  }
  const m = Math.floor(total / 60);
  return { days: '0', hours: '0', minutes: String(m), seconds: pad2(seconds), text: `${m}:${pad2(seconds)}` };
}

/* ---------------------------------- Analog math ---------------------------------- */

export interface AnalogAngles {
  hour: number;
  minute: number;
  second: number; // includes fractional ms when smooth
}

export function analogAngles(parts: ZonedParts, opts: { smooth?: boolean; direction?: 'cw' | 'ccw' } = {}): AnalogAngles {
  const dir = opts.direction === 'ccw' ? -1 : 1;
  const secFloat = parts.second + (opts.smooth ? parts.ms / 1000 : 0);
  const minFloat = parts.minute + secFloat / 60;
  const hourFloat = (parts.hour % 12) + minFloat / 60;
  return {
    hour: dir * (hourFloat / 12) * 360,
    minute: dir * (minFloat / 60) * 360,
    second: dir * (secFloat / 60) * 360,
  };
}

/* ---------------------------------- Dates ---------------------------------- */

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

export function dayOfYear(parts: Pick<ZonedParts, 'year' | 'month' | 'day'>): number {
  const start = Date.UTC(parts.year, 0, 1);
  const current = Date.UTC(parts.year, parts.month - 1, parts.day);
  return Math.round((current - start) / 86400000) + 1;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** ISO 8601 week number (weeks start Monday, week 1 contains the first Thursday). */
export function isoWeek(parts: Pick<ZonedParts, 'year' | 'month' | 'day'>): { week: number; year: number } {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: date.getUTCFullYear() };
}

const LOCALES: Record<string, string> = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE' };

export type DatePart = 'full' | 'short' | 'weekday' | 'month' | 'year' | 'day-of-year' | 'week-number' | 'day-month';

/** Format date fields for a timezone independently of the machine zone. */
export function formatDateParts(parts: ZonedParts, part: DatePart, format: 'short' | 'medium' | 'long' | 'numeric' | '2-digit', locale = 'en-US'): string {
  if (part === 'day-of-year') return `Day ${dayOfYear(parts)}`;
  if (part === 'week-number') return `Week ${pad2(isoWeek(parts).week)}`;
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
  const loc = LOCALES[locale] ?? locale;
  try {
    switch (part) {
      case 'full':
        if (format === 'numeric') return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
        if (format === 'short') return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' }).format(d);
        if (format === 'medium') return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(d);
        return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(d);
      case 'short':
        return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(d);
      case 'weekday':
        return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', weekday: format === 'short' ? 'short' : 'long' }).format(d);
      case 'month':
        return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', month: format === 'short' ? 'short' : 'long' }).format(d);
      case 'year':
        return String(parts.year);
      case 'day-month':
        return new Intl.DateTimeFormat(loc, { timeZone: 'UTC', day: 'numeric', month: format === 'numeric' ? 'numeric' : 'long' }).format(d);
    }
  } catch {
    return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
  }
  return '';
}

/* ---------------------------------- Progress ---------------------------------- */

export type ProgressMetric = 'day' | 'week' | 'month' | 'year' | 'countdown';

export interface ProgressInfo {
  fraction: number; // 0..1
  percent: number; // 0..100
  label: string;
}

/** Progress toward the end of the current day/week/month/year, in the given zone. */
export function progressFraction(parts: ZonedParts, metric: ProgressMetric, nowMs: number, countdownTarget?: string): ProgressInfo {
  if (metric === 'countdown') {
    if (!countdownTarget) return { fraction: 0, percent: 0, label: '—' };
    const target = new Date(countdownTarget).getTime();
    if (!Number.isFinite(target)) return { fraction: 0, percent: 0, label: '—' };
    const remaining = Math.max(0, target - nowMs);
    const dayWindow = 86400000;
    const frac = Math.max(0, Math.min(1, remaining / dayWindow));
    return { fraction: frac, percent: Math.round(frac * 1000) / 10, label: formatCountdown(remaining, { showDays: true }).text };
  }
  const elapsedMs = ((parts.hour * 60 + parts.minute) * 60 + parts.second) * 1000 + parts.ms;
  let frac = 0;
  if (metric === 'day') {
    frac = elapsedMs / 86400000;
  } else if (metric === 'week') {
    const daysSinceMonday = (parts.weekday + 6) % 7;
    frac = (daysSinceMonday * 86400000 + elapsedMs) / (7 * 86400000);
  } else if (metric === 'month') {
    const dim = daysInMonth(parts.year, parts.month);
    frac = ((parts.day - 1) * 86400000 + elapsedMs) / (dim * 86400000);
  } else if (metric === 'year') {
    const diy = isLeapYear(parts.year) ? 366 : 365;
    frac = ((dayOfYear(parts) - 1) * 86400000 + elapsedMs) / (diy * 86400000);
  }
  frac = Math.max(0, Math.min(1, frac));
  return { fraction: frac, percent: Math.round(frac * 1000) / 10, label: `${Math.floor(frac * 100)}%` };
}

/* ---------------------------------- Binary ---------------------------------- */

export interface BinaryColumn {
  label: string;
  bits: boolean[]; // most significant first
  value: number;
}

export function binaryTime(parts: ZonedParts, showSeconds: boolean, representation: 'bcd' | 'binary-6' | 'binary-5' | 'binary-4' = 'bcd', cycle: HourCycle = '24h'): BinaryColumn[] {
  // 12-hour mode encodes the 1..12 hour; the caller shows the AM/PM label.
  const hourValue = cycle === '12h' ? parts.hour % 12 || 12 : parts.hour;
  if (representation === 'bcd') {
    const cols: BinaryColumn[] = [
      { label: 'H', bits: bcdBits(Math.floor(hourValue / 10), 2), value: Math.floor(hourValue / 10) },
      { label: 'H', bits: bcdBits(hourValue % 10, 4), value: hourValue % 10 },
      { label: 'M', bits: bcdBits(Math.floor(parts.minute / 10), 3), value: Math.floor(parts.minute / 10) },
      { label: 'M', bits: bcdBits(parts.minute % 10, 4), value: parts.minute % 10 },
    ];
    if (showSeconds) {
      cols.push({ label: 'S', bits: bcdBits(Math.floor(parts.second / 10), 3), value: Math.floor(parts.second / 10) });
      cols.push({ label: 'S', bits: bcdBits(parts.second % 10, 4), value: parts.second % 10 });
    }
    return cols;
  }
  // Straight binary rows for hours / minutes (/ seconds) over N bits
  const bits = representation === 'binary-6' ? 6 : 5;
  const rows: BinaryColumn[] = [
    { label: 'H', bits: toBits(hourValue, bits), value: hourValue },
    { label: 'M', bits: toBits(parts.minute, bits), value: parts.minute },
  ];
  if (showSeconds) rows.push({ label: 'S', bits: toBits(parts.second, bits), value: parts.second });
  return rows;
}

export function toBits(value: number, width: number): boolean[] {
  const out: boolean[] = [];
  for (let i = width - 1; i >= 0; i--) out.push(((value >> i) & 1) === 1);
  return out;
}

export function bcdBits(value: number, width: number): boolean[] {
  return toBits(value, width);
}

/* ---------------------------------- Word clock ---------------------------------- */

export const WORD_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'it', label: 'Italiano' },
  { code: 'pt', label: 'Português' },
] as const;

export type WordLanguage = (typeof WORD_LANGUAGES)[number]['code'];

const NUM_WORDS: Record<WordLanguage, string[]> = {
  en: ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'],
  de: ['zwölf', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf'],
  es: ['doce', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once'],
  fr: ['douze', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf', 'vingt', 'vingt et une', 'vingt-deux', 'vingt-trois'],
  it: ['dodici', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove', 'venti', 'ventuno', 'ventidue', 'ventitré'],
  pt: ['doze', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezasseis', 'dezassete', 'dezoito', 'dezanove', 'vinte', 'vinte e uma', 'vinte e duas', 'vinte e três'],
};

const MIN_WORDS: Record<WordLanguage, string[]> = {
  en: ['o’clock', 'five', 'ten', 'quarter', 'twenty', 'twenty-five', 'half'],
  de: ['', 'fünf', 'zehn', 'Viertel', 'zwanzig', 'fünf', 'halb'],
  es: ['', 'cinco', 'diez', 'cuarto', 'veinte', 'veinticinco', 'media'],
  fr: ['', 'cinq', 'dix', 'quart', 'vingt', 'vingt-cinq', 'demie'],
  it: ['', 'cinque', 'dieci', 'quarto', 'venti', 'venticinque', 'mezza'],
  pt: ['', 'cinco', 'dez', 'quarto', 'vinte', 'vinte e cinco', 'meia'],
};

/** Round to the nearest five minutes, as word clocks do. */
export function roundToFive(hour24: number, minute: number): { hour24: number; hourIndex: number; step: number } {
  const step = Math.round(minute / 5) % 12; // 0..11
  let h = hour24;
  if (minute >= 58) h = (h + 1) % 24;
  const hourIndex = ((h % 12) || 12) % 24; // index into NUM_WORDS (1 = one ... 12 = twelve)
  return { hour24: h, hourIndex: h % 12 === 0 ? 12 : h % 12, step };
}

export interface WordTime {
  text: string;
  /** Lowercase words that should be highlighted (phrase mode). */
  activeWords: string[];
  hourIndex: number;
  step: number;
}

export function timeInWords(lang: WordLanguage, hour24: number, minute: number, mode: '12h' | '24h' = '12h'): WordTime {
  const { hour24: roundedHour, hourIndex, step } = roundToFive(hour24, minute);
  const nextIndex = (hourIndex % 12) + 1;
  const nextHour24 = (roundedHour + 1) % 24;
  // 12-hour mode speaks the 1..12 hour ("two"); 24-hour mode speaks the 0..23 hour ("fourteen").
  const Hcur = mode === '24h' ? hourWord24(lang, roundedHour) : NUM_WORDS[lang][hourIndex === 12 ? 0 : hourIndex];
  const Hnext = mode === '24h' ? hourWord24(lang, nextHour24) : NUM_WORDS[lang][nextIndex === 12 ? 0 : nextIndex];
  const W = MIN_WORDS[lang];
  let text = '';
  let activeWords: string[] = [];
  if (lang === 'en') {
    const hcur = Hcur.replace(/-/g, ' ');
    const hnxt = Hnext.replace(/-/g, ' ');
    if (mode === '24h' && step === 0) {
      // 24-hour wording drops "o'clock": 21:00 is "twenty one hundred".
      text = `It is ${hcur} hundred`;
      activeWords = ['it', 'is', ...hcur.split(' '), 'hundred'];
    } else if (mode === '24h' && step === 1) {
      // 14:05 is "fourteen oh five", not "five past fourteen".
      text = `It is ${hcur} oh five`;
      activeWords = ['it', 'is', ...hcur.split(' '), 'oh', 'five'];
    } else if (step === 0) {
      text = `It is ${hcur} o’clock`;
      activeWords = ['it', 'is', ...hcur.split(' '), 'o’clock'];
    } else if (step <= 6) {
      const m = W[step];
      text = step === 6 ? `It is half past ${hcur}` : `It is ${m} past ${hcur}`;
      activeWords = ['it', 'is', ...m.replace(/-/g, ' ').split(' '), 'past', ...hcur.split(' ')];
    } else {
      const m = W[12 - step];
      text = `It is ${m} to ${hnxt}`;
      activeWords = ['it', 'is', ...m.replace(/-/g, ' ').split(' '), 'to', ...hnxt.split(' ')];
    }
    // "twenty-five" → "twenty five" for readability
    text = text.replace(/-/g, ' ');
  } else if (lang === 'de') {
    const hrs = Hcur;
    const nxt = Hnext;
    if (step === 0) text = `Es ist ${hrs} Uhr`;
    else if (step === 6) text = `Es ist halb ${nxt}`;
    else if (step < 6) text = `Es ist ${W[step]} nach ${hrs}`;
    else text = step === 7 ? `Es ist fünf nach halb ${nxt}` : `Es ist ${W[12 - step]} vor ${nxt}`;
    activeWords = text.toLowerCase().split(' ');
  } else if (lang === 'es') {
    const hrs = Hcur;
    const nxt = Hnext;
    const start = hourIndex === 1 ? 'Es la' : 'Son las';
    if (step === 0) text = `${start} ${hrs} en punto`;
    else if (step === 6) text = `${start} ${hrs} y media`;
    else if (step < 6) text = `${start} ${hrs} y ${W[step]}`;
    else text = `${start} ${hrs} menos ${W[12 - step]}`;
    activeWords = text.toLowerCase().split(' ');
  } else if (lang === 'fr') {
    const hrs = Hcur;
    const start = hourIndex === 1 ? 'Il est' : 'Il est';
    if (step === 0) text = `${start} ${hrs} heure${hourIndex === 1 ? '' : 's'}`;
    else if (step === 6) text = `${start} ${hrs} heures et demie`;
    else if (step === 3) text = `${start} ${hrs} heures et quart`;
    else if (step === 9) text = `${start} ${hrs === 'une' ? 'une' : hrs} heures moins le quart`;
    else if (step < 6) text = `${start} ${hrs} heures ${W[step]}`;
    else text = `${start} ${Hnext} heures moins ${W[12 - step]}`;
    activeWords = text.toLowerCase().split(' ');
  } else if (lang === 'it') {
    const hrs = Hcur;
    if (step === 0) text = `Sono le ${hrs} in punto`;
    else if (step === 6) text = `Sono le ${hrs} e mezza`;
    else if (step === 3) text = `Sono le ${hrs} e un quarto`;
    else if (step < 6) text = `Sono le ${hrs} e ${W[step]}`;
    else text = `Sono le ${Hnext} meno ${W[12 - step]}`;
    activeWords = text.toLowerCase().split(' ');
  } else {
    const hrs = Hcur;
    if (step === 0) text = `São ${hrs} em ponto`;
    else if (step === 6) text = `São ${hrs} e meia`;
    else if (step === 3) text = `São ${hrs} e um quarto`;
    else if (step < 6) text = `São ${hrs} e ${W[step]}`;
    else text = `São ${Hnext} menos ${W[12 - step]}`;
    activeWords = text.toLowerCase().split(' ');
  }
  return { text, activeWords, hourIndex, step };
}

function hourWord24(lang: WordLanguage, hour: number): string {
  const tens = Math.floor(hour / 10);
  const ones = hour % 10;
  const onesWords: Record<WordLanguage, string[]> = {
    en: ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
    de: ['', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun'],
    es: ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve'],
    fr: ['', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'],
    it: ['', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove'],
    pt: ['', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'],
  };
  const tensWords: Record<WordLanguage, string[]> = {
    en: ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'],
    de: ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'],
    es: ['', '', 'veinte', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'],
    fr: ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'],
    it: ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'],
    pt: ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'],
  };
  const teensWords: Record<WordLanguage, string[]> = {
    en: ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'],
    de: ['zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'],
    es: ['diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve'],
    fr: ['dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'],
    it: ['dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'],
    pt: ['dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezasseis', 'dezassete', 'dezoito', 'dezanove'],
  };
  if (hour < 10) return onesWords[lang][hour] || 'zero';
  if (hour >= 10 && hour < 20) return teensWords[lang][hour - 10];
  if (hour === 20 && (lang === 'fr' || lang === 'it')) return lang === 'fr' ? 'vingt' : 'venti';
  if (lang === 'de') {
    if (ones === 0) return tensWords.de[tens];
    if (tens === 1) return onesWords.de[ones] === 'eins' ? 'elf' : `zehn${ones === 2 ? 'zwölf' : ''}`.length > 5 ? onesWords.de[ones] + 'zehn' : onesWords.de[ones] + 'zehn';
    return `${onesWords.de[ones]}und${tensWords.de[tens]}`;
  }
  return [tensWords[lang][tens], onesWords[lang][ones]].filter(Boolean).join(' ');
}

/* ---------- English letter grid (QLOCKTWO style) ---------- */

export const WORD_GRID_ROWS = [
  'ITLISASAMPM',
  'ACQUARTERDC',
  'TWENTYFIVEX',
  'HALFSTENFTO',
  'PASTERUNINE',
  'ONESIXTHREE',
  'FOURFIVETWO',
  'EIGHTELEVEN',
  'SEVENTWELVE',
  'TENSEOCLOCK',
];

const GRID_WORDS: Record<string, [number, number, number]> = {
  IT: [0, 0, 1], IS: [0, 3, 4], AM: [0, 7, 8], PM: [0, 9, 10],
  QUARTER: [1, 2, 8],
  TWENTY: [2, 0, 5], FIVE: [2, 6, 9],
  HALF: [3, 0, 3], TEN: [3, 5, 7], TO: [3, 9, 10],
  PAST: [4, 0, 3], NINE: [4, 7, 10],
  ONE: [5, 0, 2], SIX: [5, 3, 5], THREE: [5, 6, 10],
  FOUR: [6, 0, 3], TWO: [6, 8, 10],
  EIGHT: [7, 0, 4], ELEVEN: [7, 5, 10],
  SEVEN: [8, 0, 4], TWELVE: [8, 5, 10],
  OCLOCK: [9, 5, 10],
};
// "FIVE" at row 6 is the hour five, distinct from minute five at row 2.
const HOUR_WORDS = ['TWELVE', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN'];
const MINUTE_WORDS = ['OCLOCK', 'FIVE', 'TEN', 'QUARTER', 'TWENTY', 'TWENTYFIVE', 'HALF'];

/** Which letter cells are lit in the English word grid at a given time. Keys: "row-col". */
export function englishWordGrid(hour24: number, minute: number, cycle: HourCycle = '12h'): { active: Set<string>; period: 'AM' | 'PM' | '24' } {
  const active = new Set<string>();
  const add = (word: string, rowOverride?: number, minCol?: number, maxCol?: number) => {
    const cell = GRID_WORDS[word];
    if (!cell) return;
    const [row, from, to] = cell;
    for (let c = from; c <= to; c++) active.add(`${rowOverride ?? row}-${c}`);
  };
  add('IT');
  add('IS');
  const { hourIndex, step, hour24: roundedHour } = roundToFive(hour24, minute);
  // The grid has an AM/PM row. In 24-hour mode the period letters stay dark.
  const period: 'AM' | 'PM' | '24' = cycle === '24h' ? '24' : hour24 < 12 ? 'AM' : 'PM';
  if (period !== '24') add(period, 0, period === 'AM' ? 7 : 9, period === 'AM' ? 8 : 10);
  const addHour = (idx: number) => {
    const word = HOUR_WORDS[idx % 12];
    if (word === 'FIVE') {
      // hour FIVE lives at row 6 cols 4-7
      for (let c = 4; c <= 7; c++) active.add(`6-${c}`);
    } else if (word === 'TEN') {
      // hour TEN lives at row 9 cols 0-2 (the minute TEN is row 3)
      for (let c = 0; c <= 2; c++) active.add(`9-${c}`);
    } else add(word);
  };
  if (step === 0) {
    addHour(hourIndex);
    add('OCLOCK');
  } else if (step <= 6) {
    if (step === 1) add('FIVE', 2, 6, 9);
    else if (step === 2) add('TEN', 3, 5, 7);
    else if (step === 3) add('QUARTER');
    else if (step === 4) add('TWENTY');
    else if (step === 5) { add('TWENTY'); add('FIVE', 2, 6, 9); }
    else add('HALF');
    add('PAST');
    addHour(hourIndex);
  } else {
    const back = 12 - step;
    if (back === 1) add('FIVE', 2, 6, 9);
    else if (back === 2) add('TEN', 3, 5, 7);
    else if (back === 3) add('QUARTER');
    else if (back === 4) add('TWENTY');
    else if (back === 5) { add('TWENTY'); add('FIVE', 2, 6, 9); }
    add('TO');
    addHour((hourIndex % 12) + 1);
  }
  void MINUTE_WORDS;
  void roundedHour;
  return { active, period };
}
