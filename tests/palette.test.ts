import { describe, expect, it } from 'vitest';
import { adaptDesignToTheme, designTone, hslToRgb, invertLightness, luma, parseColor, resolveClockTheme, rgbToHsl } from '../src/clock/palette';
import { BUILTIN_PRESETS } from '../src/presets';
import { defaultSettings } from '../src/schema/defaults';

function brightness(color: string): number {
  const c = parseColor(color);
  if (!c) throw new Error(`not a colour: ${color}`);
  return luma(c);
}

const midnight = BUILTIN_PRESETS.find((p) => p.presetKey === 'midnight')!;
const studio = BUILTIN_PRESETS.find((p) => p.presetKey === 'studio')!;

describe('colour parsing', () => {
  it('reads hex and rgb forms', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('#0d1730')).toEqual({ r: 13, g: 23, b: 48, a: 1 });
    expect(parseColor('rgba(255, 184, 107, 0.55)')).toEqual({ r: 255, g: 184, b: 107, a: 0.55 });
    expect(parseColor('rgb(0,0,0)')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
  });
  it('rejects things that are not colours', () => {
    expect(parseColor('Europe/Zurich')).toBeNull();
    expect(parseColor('FULLSCREEN CLOCK')).toBeNull();
    expect(parseColor('24h')).toBeNull();
    expect(parseColor('#ff')).toBeNull();
    expect(parseColor('transparent')).toBeNull();
  });
  it('round-trips rgb to hsl and back', () => {
    const [h, s, l] = rgbToHsl(255, 184, 107);
    const [r, g, b] = hslToRgb(h, s, l);
    expect([r, g, b]).toEqual([255, 184, 107]);
  });
});

describe('invertLightness', () => {
  it('turns light ink dark and dark ink light, keeping hue', () => {
    expect(brightness(invertLightness('#f4f7ff')!)).toBeLessThan(0.15);
    expect(brightness(invertLightness('#0d1730')!)).toBeGreaterThan(0.8);
    const amber = parseColor(invertLightness('#ffb86b')!)!;
    const hsl = rgbToHsl(amber.r, amber.g, amber.b);
    expect(hsl[0]).toBeGreaterThan(20);
    expect(hsl[0]).toBeLessThan(45);
  });
  it('keeps alpha', () => {
    const out = parseColor(invertLightness('rgba(255,255,255,0.34)')!)!;
    expect(out.a).toBeCloseTo(0.34, 2);
    expect(luma(out)).toBeLessThan(0.1);
  });
  it('inverting twice returns the same colour', () => {
    const once = invertLightness('#123456')!;
    const twice = invertLightness(once)!;
    const a = parseColor('#123456')!;
    const b = parseColor(twice)!;
    expect(Math.abs(a.r - b.r)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.g - b.g)).toBeLessThanOrEqual(1);
    expect(Math.abs(a.b - b.b)).toBeLessThanOrEqual(1);
  });
  it('returns null for non-colours', () => {
    expect(invertLightness('Arial')).toBeNull();
  });
});

describe('design tone', () => {
  it('detects dark and light presets', () => {
    expect(designTone(midnight)).toBe('dark');
    expect(designTone(studio)).toBe('light');
    expect(designTone(BUILTIN_PRESETS.find((p) => p.presetKey === 'minimalist-white')!)).toBe('light');
    expect(designTone(BUILTIN_PRESETS.find((p) => p.presetKey === 'oled')!)).toBe('dark');
  });
});

describe('adaptDesignToTheme', () => {
  it('returns the same object when the design is already in the asked tone', () => {
    expect(adaptDesignToTheme(midnight, 'dark')).toBe(midnight);
    expect(adaptDesignToTheme(studio, 'light')).toBe(studio);
  });

  it('makes a light Midnight: bright background, dark ink, same layout and text', () => {
    const light = adaptDesignToTheme(midnight, 'light');
    expect(light).not.toBe(midnight);
    expect(midnight.canvas.background.gradient.stops[0].color).toBe('#0d1730'); // source untouched
    expect(designTone(light)).toBe('light');
    const clock = light.elements.find((e) => e.id === 'midnight-clock')!;
    const orig = midnight.elements.find((e) => e.id === 'midnight-clock')!;
    expect(brightness(clock.style.color)).toBeLessThan(0.15);
    expect(brightness(orig.style.color)).toBeGreaterThan(0.85);
    expect(brightness(String(clock.config.hourColor))).toBeLessThan(0.15);
    expect(clock.position).toEqual(orig.position);
    expect(clock.size).toEqual(orig.size);
    const note = light.elements.find((e) => e.id === 'midnight-note')!;
    expect(note.config.text).toBe('LOCAL TIME · 24H');
    expect(note.style.fontFamily).toBe('sans');
    expect(light.name).toBe('Midnight');
    expect(light.id).toBe(midnight.id);
  });

  it('makes a dark Studio: dark paper, light ink, red accent stays red', () => {
    const dark = adaptDesignToTheme(studio, 'dark');
    expect(designTone(dark)).toBe('dark');
    const clock = dark.elements.find((e) => e.id === 'studio-clock')!;
    expect(brightness(clock.style.color)).toBeGreaterThan(0.8);
    const bar = dark.elements.find((e) => e.id === 'studio-bar')!;
    const c = parseColor(bar.style.fill)!;
    const hsl = rgbToHsl(c.r, c.g, c.b);
    expect(hsl[0] < 20 || hsl[0] > 340).toBe(true);
    expect(hsl[1]).toBeGreaterThan(0.5);
    const date = dark.elements.find((e) => e.id === 'studio-date-top')!;
    expect(date.config.locale).toBe('en-GB');
  });

  it('keeps shadows dark and soft in light tone', () => {
    const analog = BUILTIN_PRESETS.find((p) => p.presetKey === 'analog-classic')!;
    const light = adaptDesignToTheme(analog, 'light');
    const dial = light.elements.find((e) => e.id === 'analog-dial')!;
    const c = parseColor(dial.style.shadow.color)!;
    expect(luma(c)).toBeLessThan(0.1);
    expect(c.a).toBeLessThan(0.3);
  });

  it('never touches image or video sources', () => {
    const withImage = JSON.parse(JSON.stringify(midnight));
    withImage.canvas.background.type = 'image';
    withImage.canvas.background.image.src = 'data:image/png;base64,AAAA';
    withImage.canvas.background.color = '#000000';
    const light = adaptDesignToTheme(withImage, 'light');
    expect(light.canvas.background.image.src).toBe('data:image/png;base64,AAAA');
  });

  it('works for every built-in preset in both directions', () => {
    for (const preset of BUILTIN_PRESETS) {
      const tone = designTone(preset);
      const other = tone === 'dark' ? 'light' : 'dark';
      const adapted = adaptDesignToTheme(preset, other);
      expect(designTone(adapted)).toBe(other);
      expect(adapted.elements.length).toBe(preset.elements.length);
      // the original preset is unchanged after adaptation
      expect(designTone(preset)).toBe(tone);
    }
  });
});

describe('resolveClockTheme', () => {
  it('follows the app theme in auto, and honours explicit dark or light', () => {
    const base = defaultSettings();
    expect(resolveClockTheme({ ...base, theme: 'dark', clockTheme: 'auto' })).toBe('dark');
    expect(resolveClockTheme({ ...base, theme: 'light', clockTheme: 'auto' })).toBe('light');
    expect(resolveClockTheme({ ...base, theme: 'dark', clockTheme: 'light' })).toBe('light');
    expect(resolveClockTheme({ ...base, theme: 'light', clockTheme: 'dark' })).toBe('dark');
  });
});
