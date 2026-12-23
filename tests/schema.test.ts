import { describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS } from '../src/presets';
import { SCHEMA_VERSION } from '../src/schema/types';
import { exportBundle, exportDesign, importDesignText, parseJson, safeFileName } from '../src/schema/io';
import { loadDesign, migrateDesign } from '../src/schema/migrate';
import { validateDesign } from '../src/schema/validate';
import { createElement } from '../src/schema/defaults';

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe('built-in presets', () => {
  it('ships 12 distinct, valid designs with the expected families', () => {
    expect(BUILTIN_PRESETS).toHaveLength(12);
    expect(new Set(BUILTIN_PRESETS.map((p) => p.name)).size).toBe(12);
    expect(new Set(BUILTIN_PRESETS.map((p) => p.id)).size).toBe(12);
    BUILTIN_PRESETS.forEach((p) => {
      expect(p.origin).toBe('builtin');
      expect(p.id).toMatch(/^preset-[a-z-]+$/);
      expect(p.canvas.width).toBe(1920);
      expect(p.canvas.height).toBe(1080);
      expect(p.elements.length).toBeGreaterThanOrEqual(3);
    });
    expect(BUILTIN_PRESETS.some((p) => p.id === 'preset-minimal')).toBe(true);
  });

  it('every preset survives validation without errors or warnings and keeps its ids', () => {
    for (const preset of BUILTIN_PRESETS) {
      const res = validateDesign(clone(preset));
      expect(res.ok, preset.id).toBe(true);
      expect(res.errors, preset.id).toEqual([]);
      expect(res.warnings, preset.id).toEqual([]);
      const normalized = res.design!;
      expect(normalized.id).toBe(preset.id);
      expect(normalized.elements.map((e) => e.id)).toEqual(preset.elements.map((e) => e.id));
      // normalization must not drop or alter key visual data
      expect(normalized.elements.map((e) => e.type)).toEqual(preset.elements.map((e) => e.type));
      expect(normalized.canvas.background.type).toBe(preset.canvas.background.type);
    }
  });

  it('uses every clock type and a broad set of element types across the library', () => {
    const types = new Set(BUILTIN_PRESETS.flatMap((p) => p.elements.map((e) => e.type)));
    ['digital-clock', 'analog-clock', 'flip-clock', 'binary-clock', 'word-clock', 'date', 'timezone-label', 'progress', 'text', 'divider', 'shape'].forEach((t) => {
      expect(types.has(t as never), t).toBe(true);
    });
  });

  it('has globally unique element ids', () => {
    const ids = BUILTIN_PRESETS.flatMap((p) => p.elements.map((e) => e.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('design validation', () => {
  it('accepts the spec example shape (legacy background.value and config.format)', () => {
    const specExample = {
      version: 1,
      id: 'design-midnight',
      name: 'Midnight',
      canvas: { width: 1920, height: 1080, background: { type: 'solid', value: '#050505' } },
      elements: [{ id: 'main-clock', type: 'digital-clock', position: { x: 960, y: 500 }, style: { fontSize: 180, fontWeight: 600, color: '#FFFFFF' }, config: { format: '24h', showSeconds: true } }],
    };
    const res = validateDesign(specExample);
    expect(res.ok).toBe(true);
    const d = res.design!;
    expect(d.canvas.background.color).toBe('#050505');
    expect(d.elements[0].id).toBe('main-clock');
    expect(d.elements[0].style.fontSize).toBe(180);
    expect(d.elements[0].config.hourCycle).toBe('24h');
    expect(d.elements[0].config.showSeconds).toBe(true);
    expect(d.origin).toBe('imported');
    expect(d.version).toBe(SCHEMA_VERSION);
  });

  it('is idempotent: validating a normalized design changes nothing important', () => {
    const once = validateDesign(clone(BUILTIN_PRESETS[2])).design!;
    const twice = validateDesign(clone(once)).design!;
    expect(twice).toEqual(once);
  });

  it('rejects non-objects and future schema versions', () => {
    expect(validateDesign(null).ok).toBe(false);
    expect(validateDesign('hello').ok).toBe(false);
    expect(validateDesign([1, 2, 3]).ok).toBe(false);
    const future = validateDesign({ version: 99, name: 'Future', elements: [] });
    expect(future.ok).toBe(false);
    expect(future.errors[0]).toContain('newer');
  });

  it('skips unknown element types with a warning and keeps valid ones', () => {
    const res = validateDesign({
      version: 1,
      name: 'Mixed',
      elements: [
        { type: 'not-a-real-clock', id: 'bad' },
        { type: 'text', id: 'good', config: { text: 'Hi' } },
        { type: 'analog-clock', id: 'good', config: {} }, // duplicate id gets a fresh one
        null,
        42,
      ],
    });
    expect(res.ok).toBe(true);
    expect(res.design!.elements.map((e) => e.type)).toEqual(['text', 'analog-clock']);
    expect(new Set(res.design!.elements.map((e) => e.id)).size).toBe(2);
    expect(res.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('sanitizes numbers, colors, timezones and unsafe URLs', () => {
    const res = validateDesign({
      version: 1,
      name: 'X'.repeat(500),
      canvas: { width: 99999, height: -5, background: { type: 'image', image: { src: 'javascript:alert(1)', blur: 999, opacity: 7 } } },
      elements: [
        {
          type: 'digital-clock',
          id: 'bad id with spaces!!',
          position: { x: 'abc', y: Infinity },
          rotation: 99999,
          opacity: 5,
          size: { width: -10, height: 1e9 },
          style: { color: 'expression(alert(1))', fontSize: 99999, fontWeight: 333, textAlign: 'justify' },
          config: { timezone: 'Invalid/Zone', format: 'weird' },
        },
      ],
    });
    expect(res.ok).toBe(true);
    const d = res.design!;
    expect(d.name.length).toBeLessThanOrEqual(80);
    expect(d.canvas.width).toBe(7680);
    expect(d.canvas.height).toBe(240);
    expect(d.canvas.background.image.src).toBe('');
    expect(d.canvas.background.image.blur).toBe(60);
    expect(d.canvas.background.image.opacity).toBe(1);
    const el = d.elements[0];
    expect(el.id).toMatch(/^el-/);
    expect(el.position.x).toBe(960);
    expect(el.position.y).toBe(540);
    expect(el.rotation).toBe(3600);
    expect(el.opacity).toBe(1);
    expect(el.size.width).toBe(8);
    expect(el.style.color).toBe('#ffffff');
    expect(el.style.fontSize).toBe(1200);
    expect(el.style.fontWeight).toBe(300);
    expect(el.style.textAlign).toBe('center');
    expect(el.config.timezone).toBe('local');
    expect(el.config.hourCycle).toBe('inherit');
  });

  it('allows only safe asset URLs in designs', () => {
    const withSrc = (src: string) =>
      validateDesign({ version: 1, name: 'Bg', canvas: { width: 1920, height: 1080, background: { type: 'image', image: { src } } }, elements: [] }).design!.canvas.background.image.src;
    expect(withSrc('javascript:alert(1)')).toBe('');
    expect(withSrc('data:text/html;base64,PHNjcmlwdD4=')).toBe('');
    expect(withSrc('file:///etc/passwd')).toBe('');
    expect(withSrc('http://example.com/a.png')).toBe('');
    expect(withSrc('https://example.com/a.png')).toBe('https://example.com/a.png');
    expect(withSrc('asset://img-123_bg.jpg')).toBe('asset://img-123_bg.jpg');
    expect(withSrc('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(withSrc('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');
  });

  it('keeps gradient stops inside element config intact', () => {
    const el = createElement('analog-clock', { dialGradient: { type: 'radial', angle: 0, stops: [{ color: '#ffffff', position: 0 }, { color: '#dddddd', position: 1 }] } });
    const res = validateDesign({ version: 1, name: 'G', elements: [clone(el)] });
    const grad = res.design!.elements[0].config.dialGradient as { stops: { color: string }[] };
    expect(grad.stops[0].color).toBe('#ffffff');
    expect(grad.stops[1].color).toBe('#dddddd');
  });

  it('ignores prototype-pollution keys', () => {
    const raw = JSON.parse('{"version":1,"name":"Proto","__proto__":{"polluted":true},"elements":[{"type":"text","config":{"__proto__":{"polluted":true},"constructor":{"prototype":{"x":1}},"text":"safe"}}]}');
    const res = validateDesign(raw);
    expect(res.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(res.design!.elements[0].config, '__proto__')).toBe(false);
    expect(res.design!.elements[0].config.text).toBe('safe');
  });

  it('caps the number of elements', () => {
    const many = Array.from({ length: 320 }, (_, i) => ({ type: 'text', id: `t${i}`, config: { text: 'x' } }));
    const res = validateDesign({ version: 1, name: 'Many', elements: many });
    expect(res.ok).toBe(true);
    expect(res.design!.elements).toHaveLength(300);
    expect(res.warnings.some((w) => w.includes('300'))).toBe(true);
  });
});

describe('migration', () => {
  it('migrates unversioned legacy data to the current schema version', () => {
    const legacy = { name: 'Old', canvas: { width: 1920, height: 1080, background: { type: 'solid', value: '#000000' } }, elements: [{ type: 'digital-clock', config: { format: '12h' } }] };
    const migrated = migrateDesign(legacy) as Record<string, unknown>;
    expect(migrated.version).toBe(SCHEMA_VERSION);
    const res = loadDesign(legacy);
    expect(res.ok).toBe(true);
    expect(res.design!.elements[0].config.hourCycle).toBe('12h');
  });

  it('rejects future versions through loadDesign', () => {
    expect(loadDesign({ version: 5, name: 'Newer', elements: [] }).ok).toBe(false);
  });
});

describe('import and export', () => {
  const design = clone(BUILTIN_PRESETS[1]);
  design.origin = 'user';

  it('exports a versioned envelope and imports it back', () => {
    const text = exportDesign(design);
    const parsed = JSON.parse(text);
    expect(parsed).toMatchObject({ app: 'fullscreen-clock', kind: 'design', schemaVersion: SCHEMA_VERSION });
    const res = importDesignText(text);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.kind).toBe('design');
      expect(res.designs).toHaveLength(1);
      expect(res.designs[0].origin).toBe('imported');
      expect(res.designs[0].name).toBe(design.name);
      expect(res.designs[0].elements).toHaveLength(design.elements.length);
    }
  });

  it('imports a raw design object without an envelope', () => {
    const res = importDesignText(JSON.stringify(design));
    expect(res.ok).toBe(true);
  });

  it('rejects a bundle when any entry is broken, importing nothing', () => {
    const text = exportBundle({ designs: [design, { ...design, name: 'Broken', elements: 'nope' } as never, null as never] });
    const res = importDesignText(text);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/broken|not a valid design/i);
    const partial = importDesignText(JSON.stringify({ kind: 'bundle', designs: [design, 42, { version: 9 }] }));
    expect(partial.ok).toBe(false);
    if (!partial.ok) expect(partial.error).toMatch(/not a valid design/i);
  });

  it('imports a valid multi-design set and rejects unsupported or future files', () => {
    const res = importDesignText(JSON.stringify({ app: 'fullscreen-clock', kind: 'designs', schemaVersion: 1, designs: [design, { ...design, id: 'other', name: 'Second' }] }));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.kind).toBe('designs');
      expect(res.designs).toHaveLength(2);
    }
    const plugin = importDesignText(JSON.stringify({ app: 'fullscreen-clock', kind: 'plugin', id: 'x', designs: [] }));
    expect(plugin.ok).toBe(false);
    if (!plugin.ok) expect(plugin.error).toMatch(/plugin package/i);
    const future = importDesignText(JSON.stringify({ app: 'fullscreen-clock', kind: 'designs', schemaVersion: 99, designs: [design] }));
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.error).toMatch(/schema version 99/i);
    const otherApp = importDesignText(JSON.stringify({ app: 'something-else', kind: 'design', design }));
    expect(otherApp.ok).toBe(false);
    if (!otherApp.ok) expect(otherApp.error).toMatch(/not a Fullscreen Clock export/i);
  });

  it('never executes code and reports bad input cleanly', () => {
    expect(importDesignText('{not json').ok).toBe(false);
    expect(importDesignText('"just a string"').ok).toBe(false);
    expect(importDesignText('[]').ok).toBe(false);
    expect(importDesignText('null').ok).toBe(false);
    expect(importDesignText(JSON.stringify({ version: 1, name: 'Empty bundle', designs: [] })).ok).toBe(false);
    const huge = importDesignText(' '.repeat(72_000_001));
    expect(huge.ok).toBe(false);
    expect(parseJson('{').ok).toBe(false);
    // a string that looks like an expression stays a string
    const res = importDesignText(JSON.stringify({ version: 1, name: 'Code', elements: [{ type: 'text', config: { text: 'process.exit(1)' } }] }));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.designs[0].elements[0].config.text).toBe('process.exit(1)');
  });

  it('creates safe file names', () => {
    expect(safeFileName('Midnight Glow!', 'json')).toBe('midnight-glow.json');
    expect(safeFileName('../../etc/passwd', 'json')).toBe('etcpasswd.json');
    expect(safeFileName('   ', 'json')).toBe('design.json');
  });
});
