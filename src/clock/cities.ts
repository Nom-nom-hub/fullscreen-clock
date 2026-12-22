export interface City {
  city: string;
  country: string;
  tz: string;
}

/** Curated city list used by the timezone picker and world-clock presets. Offline. */
export const CITIES: City[] = [
  { city: 'London', country: 'United Kingdom', tz: 'Europe/London' },
  { city: 'Paris', country: 'France', tz: 'Europe/Paris' },
  { city: 'Berlin', country: 'Germany', tz: 'Europe/Berlin' },
  { city: 'Madrid', country: 'Spain', tz: 'Europe/Madrid' },
  { city: 'Rome', country: 'Italy', tz: 'Europe/Rome' },
  { city: 'Amsterdam', country: 'Netherlands', tz: 'Europe/Amsterdam' },
  { city: 'Zurich', country: 'Switzerland', tz: 'Europe/Zurich' },
  { city: 'Stockholm', country: 'Sweden', tz: 'Europe/Stockholm' },
  { city: 'Warsaw', country: 'Poland', tz: 'Europe/Warsaw' },
  { city: 'Athens', country: 'Greece', tz: 'Europe/Athens' },
  { city: 'Istanbul', country: 'Türkiye', tz: 'Europe/Istanbul' },
  { city: 'Moscow', country: 'Russia', tz: 'Europe/Moscow' },
  { city: 'Lisbon', country: 'Portugal', tz: 'Europe/Lisbon' },
  { city: 'Dublin', country: 'Ireland', tz: 'Europe/Dublin' },
  { city: 'Reykjavik', country: 'Iceland', tz: 'Atlantic/Reykjavik' },
  { city: 'New York', country: 'United States', tz: 'America/New_York' },
  { city: 'Chicago', country: 'United States', tz: 'America/Chicago' },
  { city: 'Denver', country: 'United States', tz: 'America/Denver' },
  { city: 'Los Angeles', country: 'United States', tz: 'America/Los_Angeles' },
  { city: 'Seattle', country: 'United States', tz: 'America/Los_Angeles' },
  { city: 'Miami', country: 'United States', tz: 'America/New_York' },
  { city: 'Toronto', country: 'Canada', tz: 'America/Toronto' },
  { city: 'Vancouver', country: 'Canada', tz: 'America/Vancouver' },
  { city: 'Mexico City', country: 'Mexico', tz: 'America/Mexico_City' },
  { city: 'Bogotá', country: 'Colombia', tz: 'America/Bogota' },
  { city: 'Lima', country: 'Peru', tz: 'America/Lima' },
  { city: 'São Paulo', country: 'Brazil', tz: 'America/Sao_Paulo' },
  { city: 'Buenos Aires', country: 'Argentina', tz: 'America/Argentina/Buenos_Aires' },
  { city: 'Santiago', country: 'Chile', tz: 'America/Santiago' },
  { city: 'Honolulu', country: 'United States', tz: 'Pacific/Honolulu' },
  { city: 'Anchorage', country: 'United States', tz: 'America/Anchorage' },
  { city: 'Cairo', country: 'Egypt', tz: 'Africa/Cairo' },
  { city: 'Lagos', country: 'Nigeria', tz: 'Africa/Lagos' },
  { city: 'Nairobi', country: 'Kenya', tz: 'Africa/Nairobi' },
  { city: 'Johannesburg', country: 'South Africa', tz: 'Africa/Johannesburg' },
  { city: 'Casablanca', country: 'Morocco', tz: 'Africa/Casablanca' },
  { city: 'Accra', country: 'Ghana', tz: 'Africa/Accra' },
  { city: 'Dubai', country: 'United Arab Emirates', tz: 'Asia/Dubai' },
  { city: 'Riyadh', country: 'Saudi Arabia', tz: 'Asia/Riyadh' },
  { city: 'Tel Aviv', country: 'Israel', tz: 'Asia/Jerusalem' },
  { city: 'Karachi', country: 'Pakistan', tz: 'Asia/Karachi' },
  { city: 'Mumbai', country: 'India', tz: 'Asia/Kolkata' },
  { city: 'New Delhi', country: 'India', tz: 'Asia/Kolkata' },
  { city: 'Dhaka', country: 'Bangladesh', tz: 'Asia/Dhaka' },
  { city: 'Bangkok', country: 'Thailand', tz: 'Asia/Bangkok' },
  { city: 'Jakarta', country: 'Indonesia', tz: 'Asia/Jakarta' },
  { city: 'Singapore', country: 'Singapore', tz: 'Asia/Singapore' },
  { city: 'Hong Kong', country: 'China', tz: 'Asia/Hong_Kong' },
  { city: 'Shanghai', country: 'China', tz: 'Asia/Shanghai' },
  { city: 'Beijing', country: 'China', tz: 'Asia/Shanghai' },
  { city: 'Taipei', country: 'Taiwan', tz: 'Asia/Taipei' },
  { city: 'Seoul', country: 'South Korea', tz: 'Asia/Seoul' },
  { city: 'Tokyo', country: 'Japan', tz: 'Asia/Tokyo' },
  { city: 'Osaka', country: 'Japan', tz: 'Asia/Tokyo' },
  { city: 'Sydney', country: 'Australia', tz: 'Australia/Sydney' },
  { city: 'Melbourne', country: 'Australia', tz: 'Australia/Melbourne' },
  { city: 'Brisbane', country: 'Australia', tz: 'Australia/Brisbane' },
  { city: 'Perth', country: 'Australia', tz: 'Australia/Perth' },
  { city: 'Auckland', country: 'New Zealand', tz: 'Pacific/Auckland' },
  { city: 'Fiji', country: 'Fiji', tz: 'Pacific/Fiji' },
  { city: 'UTC', country: 'Coordinated Universal Time', tz: 'UTC' },
];

export function searchCities(query: string, limit = 30): City[] {
  const q = query.trim().toLowerCase();
  if (!q) return CITIES.slice(0, limit);
  const scored = CITIES.map((c) => {
    const city = c.city.toLowerCase();
    const country = c.country.toLowerCase();
    let score = 0;
    if (city === q) score = 100;
    else if (city.startsWith(q)) score = 80;
    else if (city.includes(q)) score = 60;
    else if (c.tz.toLowerCase().includes(q)) score = 40;
    else if (country.includes(q)) score = 30;
    return { c, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.c.city.localeCompare(b.c.city));
  return scored.slice(0, limit).map((x) => x.c);
}

export function cityForZone(tz: string): string {
  const hit = CITIES.find((c) => c.tz === tz);
  if (hit) return hit.city;
  const seg = tz.split('/').pop() || tz;
  return seg.replace(/_/g, ' ');
}

export function allTimeZones(): string[] {
  const set = new Set<string>(['UTC']);
  try {
    const zones = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
    zones.forEach((z) => set.add(z));
  } catch {
    /* ignore */
  }
  CITIES.forEach((c) => set.add(c.tz));
  return Array.from(set).sort();
}
