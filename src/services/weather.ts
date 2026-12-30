/** Optional live weather via Open-Meteo (no key). Degrades cleanly offline. */

export type WeatherUnit = 'metric' | 'imperial';

export interface WeatherData {
  tempC: number;
  code: number;
  label: string;
  icon: string;
  fetchedAt: number;
  offline: boolean;
}

const CACHE_KEY = 'fsc.weather.cache.v1';

/** Convert a stored Celsius reading to the unit chosen in Settings → Weather. */
export function weatherTemperature(tempC: number, unit: WeatherUnit): number {
  return unit === 'imperial' ? (tempC * 9) / 5 + 32 : tempC;
}

/** Temperature shown inside a Weather element (for example 21° or 70°). */
export function formatWeatherTemperature(tempC: number, unit: WeatherUnit): string {
  return `${Math.round(weatherTemperature(tempC, unit))}°`;
}

/** Full label for cards, toasts and summaries (for example 21°C · Clear). */
export function formatWeatherSummary(data: Pick<WeatherData, 'tempC' | 'label'>, unit: WeatherUnit): string {
  const symbol = unit === 'imperial' ? '°F' : '°C';
  return `${Math.round(weatherTemperature(data.tempC, unit))}${symbol} · ${data.label}`;
}

export function weatherLabel(code: number): { label: string; icon: string } {
  if (code === 0) return { label: 'Clear', icon: '☀' };
  if (code <= 2) return { label: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { label: 'Overcast', icon: '☁' };
  if (code <= 48) return { label: 'Fog', icon: '≡' };
  if (code <= 57) return { label: 'Drizzle', icon: '☂' };
  if (code <= 67) return { label: 'Rain', icon: '☂' };
  if (code <= 77) return { label: 'Snow', icon: '❄' };
  if (code <= 82) return { label: 'Showers', icon: '☂' };
  if (code <= 86) return { label: 'Snow showers', icon: '❄' };
  return { label: 'Thunderstorm', icon: '⚡' };
}

export function readWeatherCache(): WeatherData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as WeatherData;
    return typeof d.tempC === 'number' && Date.now() - d.fetchedAt < 60 * 60000 ? d : null;
  } catch {
    return null;
  }
}

export async function fetchWeather(lat: number, lon: number): Promise<WeatherData | null> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,weather_code`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return null;
    const json = (await res.json()) as { current?: { temperature_2m?: number; weather_code?: number } };
    if (typeof json.current?.temperature_2m !== 'number') return null;
    const code = json.current.weather_code ?? 0;
    const meta = weatherLabel(code);
    const data: WeatherData = { tempC: json.current.temperature_2m, code, label: meta.label, icon: meta.icon, fetchedAt: Date.now(), offline: false };
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
    return data;
  } catch {
    return null;
  }
}
