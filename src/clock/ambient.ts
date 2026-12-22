/** Ambient widget math: moon phase, sun times and month grid. Pure functions, no DOM. */

const SYNODIC_MONTH_DAYS = 29.530588853;
const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const DAY_MS = 86_400_000;

const PHASE_NAMES = [
  'New Moon',
  'Waxing Crescent',
  'First Quarter',
  'Waxing Gibbous',
  'Full Moon',
  'Waning Gibbous',
  'Last Quarter',
  'Waning Crescent',
] as const;

export interface MoonInfo {
  /** Synodic phase 0..1 (0 = new moon, 0.5 = full moon). */
  phase: number;
  /** Lit fraction of the visible disc, 0..1. */
  illumination: number;
  waxing: boolean;
  name: string;
}

export function moonPhase(date: Date): MoonInfo {
  const ms = date.getTime();
  const days = (ms - NEW_MOON_EPOCH_MS) / DAY_MS;
  const phase = ((days / SYNODIC_MONTH_DAYS) % 1 + 1) % 1;
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const index = Math.round(phase * 8) % 8;
  return { phase, illumination, waxing: phase < 0.5, name: PHASE_NAMES[index] };
}

export interface SunInfo {
  /** UTC minutes of day (can be fractional), null for polar day or polar night. */
  sunriseMin: number | null;
  sunsetMin: number | null;
  daylightMin: number;
  /** Fraction of the daylight period that has passed, 0..1. */
  progress: number;
  up: boolean;
  altitudeDeg: number;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

function dayOfYearUTC(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((date.getTime() - start) / DAY_MS) + 1;
}

/** Approximate sunrise, sunset, daylight progress and solar altitude for a location. */
export function sunTimesUTC(date: Date, lat: number, lon: number): SunInfo {
  const latRad = Math.max(-89.9, Math.min(89.9, lat)) * DEG;
  const doy = dayOfYearUTC(date);
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const gamma = (2 * Math.PI / 365) * (doy - 1 + (utcHours - 12) / 24);
  const eqtime = 229.18 * (
    0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma)
  );
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const zenith = 90.833 * DEG;
  const cosOmega = (Math.cos(zenith) - Math.sin(latRad) * Math.sin(decl)) / (Math.cos(latRad) * Math.cos(decl));
  const tod = utcHours * 60;
  // Solar altitude: hour angle from the equation of time and longitude.
  const hourAngle = (tod / 4 - 180 + lon + eqtime / 4) * DEG;
  const sinAlt = Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngle);
  const altitudeDeg = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD;

  if (cosOmega >= 1) {
    // Polar night: the sun stays below the horizon all day.
    return { sunriseMin: null, sunsetMin: null, daylightMin: 0, progress: 0, up: false, altitudeDeg };
  }
  if (cosOmega <= -1) {
    // Polar day: the sun stays above the horizon all day.
    return { sunriseMin: null, sunsetMin: null, daylightMin: 1440, progress: Math.min(1, Math.max(0, tod / 1440)), up: true, altitudeDeg };
  }
  const omegaDeg = Math.acos(cosOmega) * RAD;
  const normalize = (m: number) => ((m % 1440) + 1440) % 1440;
  const sunriseRaw = 720 - 4 * (lon + omegaDeg) - eqtime;
  const sunsetRaw = 720 - 4 * (lon - omegaDeg) - eqtime;
  const sunriseMin = normalize(sunriseRaw);
  const sunsetMin = normalize(sunsetRaw);
  const daylightMin = sunsetMin - sunriseMin > 0 ? sunsetMin - sunriseMin : 1440 - (sunriseMin - sunsetMin);
  // The sun is up when the solar altitude is above the refraction-corrected horizon.
  const up = altitudeDeg > -0.833;
  const elapsed = up ? ((tod - sunriseMin) % 1440 + 1440) % 1440 : daylightMin + 1;
  const progress = Math.min(1, Math.max(0, elapsed / Math.max(1, daylightMin)));
  return { sunriseMin, sunsetMin, daylightMin, progress: up ? progress : 0, up, altitudeDeg };
}

export interface MonthCell {
  day: number;
  inMonth: boolean;
}

/** 42 cells (6 weeks) for a month. weekStartsOn: 0 = Sunday, 1 = Monday. */
export function monthGrid(year: number, monthIndex: number, weekStartsOn = 0): MonthCell[] {
  const y = Math.max(1970, Math.min(2200, Math.round(year)));
  const m = ((Math.round(monthIndex) % 12) + 12) % 12;
  const start = Math.max(0, Math.min(6, Math.round(weekStartsOn)));
  const firstDow = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const offset = (firstDow - start + 7) % 7;
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const prevMonthDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i++) {
    const n = i - offset + 1;
    if (n <= 0) cells.push({ day: prevMonthDays + n, inMonth: false });
    else if (n > daysInMonth) cells.push({ day: n - daysInMonth, inMonth: false });
    else cells.push({ day: n, inMonth: true });
  }
  return cells;
}
