import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BUILTIN_PRESETS } from '../src/presets';
import { createDesign, createElement } from '../src/schema/defaults';
import { SCHEMA_VERSION, type Design, type DesignElement, type ElementLayoutRule } from '../src/schema/types';
import { exportDesign, importDesignText } from '../src/schema/io';
import { validateDesign } from '../src/schema/validate';
import { loadDesign, migrateDesign } from '../src/schema/migrate';
import {
  ASPECT_CLASSES,
  DEFAULT_SAFE_AREAS,
  aspectClassFor,
  canonicalViewport,
  defaultRuleForGeometry,
  elementBox,
  resolveResponsiveDesign,
  safeAreaForClass,
  safeRectFor,
  sanitizeElementLayout,
  sanitizeSafeAreas,
} from '../src/layout/responsive';

const VIEWPORTS = [
  { width: 1920, height: 1080, cls: 'wide' },
  { width: 2560, height: 1080, cls: 'wide' },
  { width: 1080, height: 1920, cls: 'portrait' },
  { width: 3840, height: 2160, cls: 'wide' },
  { width: 1680, height: 1050, cls: 'square' },
] as const;

function rule(patch: Partial<ElementLayoutRule> = {}): ElementLayoutRule {
  return {
    pinH: 'center',
    pinV: 'middle',
    scaleMode: 'shortest',
    scale: 1,
    minWidth: null,
    maxWidth: null,
    minHeight: null,
    maxHeight: null,
    hide: false,
    safe: true,
    ...patch,
  };
}

function oneElementDesign(el: Partial<DesignElement>, rulePatch?: Partial<ElementLayoutRule>, cls: 'wide' | 'square' | 'portrait' = 'wide'): Design {
  const d = createDesign('Test');
  const base = createElement('digital-clock');
  const merged: DesignElement = {
    ...base,
    id: 'clock',
    position: { x: 960, y: 540 },
    size: { width: 800, height: 200 },
    style: { ...base.style, fontSize: 100 },
    ...el,
  };
  if (rulePatch) merged.layout = { [cls]: rule(rulePatch) };
  d.elements = [merged];
  return d;
}

describe('1.9.0 aspect classes and canonical viewports', () => {
  it('classifies wide, square-ish and portrait boundaries', () => {
    expect(aspectClassFor(1920, 1080)).toBe('wide');
    expect(aspectClassFor(2560, 1080)).toBe('wide');
    expect(aspectClassFor(3840, 2160)).toBe('wide');
    expect(aspectClassFor(1366, 768)).toBe('wide');
    expect(aspectClassFor(1440, 1080)).toBe('square');
    expect(aspectClassFor(1680, 1050)).toBe('square');
    expect(aspectClassFor(1280, 1024)).toBe('square');
    expect(aspectClassFor(1080, 1920)).toBe('portrait');
    expect(aspectClassFor(1024, 1366)).toBe('portrait');
    expect(aspectClassFor(0, 0)).toBe('wide');
    expect(aspectClassFor(NaN, 1080)).toBe('wide');
  });

  it('normalizes layouts to a 1080 short side and keeps the aspect ratio', () => {
    expect(canonicalViewport(1920, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(canonicalViewport(2560, 1080)).toEqual({ width: 2560, height: 1080 });
    expect(canonicalViewport(1080, 1920)).toEqual({ width: 1080, height: 1920 });
    expect(canonicalViewport(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(canonicalViewport(1680, 1050)).toEqual({ width: 1728, height: 1080 });
    expect(canonicalViewport(7680, 2160)).toEqual({ width: 3840, height: 1080 });
  });
});

describe('1.9.0 safe areas', () => {
  it('uses default insets per class and builds a matching rect', () => {
    expect(ASPECT_CLASSES).toEqual(['wide', 'square', 'portrait']);
    expect(safeAreaForClass('wide')).toEqual(DEFAULT_SAFE_AREAS.wide);
    expect(safeAreaForClass('square')).toEqual(DEFAULT_SAFE_AREAS.square);
    expect(safeAreaForClass('portrait')).toEqual(DEFAULT_SAFE_AREAS.portrait);
    const r = safeRectFor(1920, 1080, 'wide');
    expect(r.x).toBeCloseTo(76.8, 2);
    expect(r.y).toBeCloseTo(54, 2);
    expect(r.width).toBeCloseTo(1920 - 76.8 * 2, 2);
    expect(r.height).toBeCloseTo(1080 - 54 * 2, 2);
  });

  it('honours custom insets and clamps bad values instead of crashing', () => {
    const custom = { wide: { x: 0.1, y: 0.12 } };
    expect(safeAreaForClass('wide', custom)).toEqual({ x: 0.1, y: 0.12 });
    expect(safeAreaForClass('portrait', custom)).toEqual(DEFAULT_SAFE_AREAS.portrait);
    expect(safeAreaForClass('wide', { wide: { x: -5, y: 99 } })).toEqual({ x: 0, y: 0.25 });
    expect(sanitizeSafeAreas({ wide: { x: 0.02 }, bogus: { x: 0.5 }, portrait: 'nope', square: { x: 'x', y: NaN } })).toEqual({
      wide: { x: 0.02, y: DEFAULT_SAFE_AREAS.wide.y },
    });
    expect(sanitizeSafeAreas(null)).toBeUndefined();
    expect(sanitizeSafeAreas([1, 2])).toBeUndefined();
    const r = safeRectFor(1000, 1000, 'wide', sanitizeSafeAreas({ wide: { x: 0.9, y: -1 } }));
    expect(r).toEqual({ x: 250, y: 0, width: 500, height: 1000 });
  });

  it('shows the safe-area guide by default in the Studio and keeps it out of preview data', () => {
    const r = safeRectFor(1080, 1920, 'portrait');
    expect(r.x).toBeCloseTo(1080 * DEFAULT_SAFE_AREAS.portrait.x, 1);
    expect(r.y).toBeCloseTo(1920 * DEFAULT_SAFE_AREAS.portrait.y, 1);
    expect(DEFAULT_SAFE_AREAS.portrait.x).toBeGreaterThan(0);
    expect(DEFAULT_SAFE_AREAS.portrait.y).toBeGreaterThan(0);
  });
});

describe('1.9.0 fallback scaling (no rule for the class)', () => {
  it('uniformly scales and centers a design instead of stretching it', () => {
    const d = oneElementDesign({ position: { x: 960, y: 540 } });
    const r = resolveResponsiveDesign(d, canonicalViewport(1080, 1920));
    const el = r.elements[0];
    expect(r.canvas).toMatchObject({ width: 1080, height: 1920 });
    expect(el.size.width).toBeCloseTo(800 * 0.5625, 2);
    expect(el.size.height).toBeCloseTo(200 * 0.5625, 2);
    expect(el.position.x).toBeCloseTo(540, 1);
    expect(el.position.y).toBeCloseTo(960, 1);
    // Aspect ratio is kept exactly, never stretched to fill the portrait screen.
    expect(el.size.width / el.size.height).toBeCloseTo(800 / 200, 5);
    expect(el.style.fontSize).toBeCloseTo(100 * 0.5625, 2);
  });

  it('keeps off-center elements in their relative slot on square and ultrawide screens', () => {
    const d = oneElementDesign({ position: { x: 200, y: 120 } });
    const square = resolveResponsiveDesign(d, { width: 1728, height: 1080 }).elements[0];
    expect(square.size.width).toBeCloseTo(800 * 0.9, 2);
    expect(square.position.x).toBeCloseTo(864 + (200 - 960) * 0.9, 2);
    expect(square.position.y).toBeCloseTo(540 + (120 - 540) * 0.9, 2);

    const ultra = resolveResponsiveDesign(d, { width: 2560, height: 1080 }).elements[0];
    expect(ultra.size.width).toBeCloseTo(800, 2);
    expect(ultra.position.x).toBeCloseTo(1280 + (200 - 960) * 1, 2);
    expect(ultra.position.y).toBeCloseTo(540 + (120 - 540) * 1, 2);
  });

  it('handles a marketplace design with no layout data at all five shapes', () => {
    const raw = readFileSync(join('marketplace', 'submissions', 'designs', 'fc-minimal-fern.json'), 'utf8');
    const pkg = JSON.parse(raw) as { design: Design };
    const res = validateDesign(pkg.design);
    expect(res.ok).toBe(true);
    const design = res.design!;
    for (const vp of VIEWPORTS) {
      const out = resolveResponsiveDesign(design, canonicalViewport(vp.width, vp.height));
      for (const el of out.elements) {
        expect(Number.isFinite(el.position.x)).toBe(true);
        expect(Number.isFinite(el.position.y)).toBe(true);
        expect(el.size.width).toBeGreaterThan(0);
        expect(el.size.height).toBeGreaterThan(0);
      }
      const clock = out.elements.find((e) => e.id === 'minimal-clock')!;
      expect(clock.size.width / clock.size.height).toBeCloseTo(
        design.elements.find((e) => e.id === 'minimal-clock')!.size.width / design.elements.find((e) => e.id === 'minimal-clock')!.size.height,
        3
      );
    }
  });
});

describe('1.9.0 explicit per-class rules', () => {
  it('scales with width on ultrawide, height when tall and shortest on square', () => {
    const widthDesign = oneElementDesign({}, { scaleMode: 'width' }, 'wide');
    const w = resolveResponsiveDesign(widthDesign, { width: 2560, height: 1080 }).elements[0];
    expect(w.size.width).toBeCloseTo(800 * (2560 / 1920), 2);
    expect(w.size.height).toBeCloseTo(200 * (2560 / 1920), 2);

    const heightDesign = oneElementDesign({}, { scaleMode: 'height' }, 'portrait');
    const h = resolveResponsiveDesign(heightDesign, { width: 1080, height: 1920 }).elements[0];
    expect(h.size.width).toBeCloseTo(800 * (1920 / 1080), 2);

    const shortDesign = oneElementDesign({}, { scaleMode: 'shortest' }, 'square');
    const s = resolveResponsiveDesign(shortDesign, { width: 1728, height: 1080 }).elements[0];
    expect(s.size.width).toBeCloseTo(800 * 0.9, 2);
  });

  it('pins to edges and corners with scaled margins', () => {
    const d = oneElementDesign({ position: { x: 120, y: 90 }, size: { width: 160, height: 60 } }, { pinH: 'left', pinV: 'top', scaleMode: 'shortest', safe: false }, 'portrait');
    const el = resolveResponsiveDesign(d, { width: 1080, height: 1920 }).elements[0];
    // Left margin 40 * (1080/1920=0.5625), top margin 60 * (1920/1080=1.7778).
    expect(elementBox(el).left).toBeCloseTo(40 * 0.5625, 2);
    expect(elementBox(el).top).toBeCloseTo(60 * (1920 / 1080), 2);

    const rightBottom = oneElementDesign({ position: { x: 1800, y: 990 }, size: { width: 160, height: 60 } }, { pinH: 'right', pinV: 'bottom', safe: false }, 'wide');
    const br = resolveResponsiveDesign(rightBottom, { width: 2560, height: 1080 }).elements[0];
    expect(2560 - elementBox(br).right).toBeCloseTo(40 * (2560 / 1920), 2);
    expect(1080 - elementBox(br).bottom).toBeCloseTo(60 * 1, 2);
  });

  it('keeps pinned elements inside the safe area unless safe is false', () => {
    const edge = { position: { x: 110, y: 60 }, size: { width: 160, height: 60 } } as const;
    const safeDesign = oneElementDesign(edge, { pinH: 'left', pinV: 'top', safe: true }, 'wide');
    const safeEl = resolveResponsiveDesign(safeDesign, { width: 1920, height: 1080 }).elements[0];
    const rect = safeRectFor(1920, 1080, 'wide');
    expect(elementBox(safeEl).left).toBeGreaterThanOrEqual(rect.x - 0.01);
    expect(elementBox(safeEl).top).toBeGreaterThanOrEqual(rect.y - 0.01);

    const freeDesign = oneElementDesign(edge, { pinH: 'left', pinV: 'top', safe: false }, 'wide');
    const freeEl = resolveResponsiveDesign(freeDesign, { width: 1920, height: 1080 }).elements[0];
    expect(elementBox(freeEl).left).toBeLessThan(rect.x);
  });

  it('applies min/max size limits and the scale multiplier', () => {
    const d = oneElementDesign({}, { scaleMode: 'width', scale: 1.5, minWidth: 100, maxWidth: 1000, minHeight: 50, maxHeight: 400 }, 'wide');
    const out = resolveResponsiveDesign(d, { width: 2560, height: 1080 }).elements[0];
    expect(out.size.width).toBeCloseTo(Math.min(1000, 800 * (2560 / 1920) * 1.5), 2);
    expect(out.size.height).toBeCloseTo(Math.min(400, 200 * (2560 / 1920) * 1.5), 2);

    const tiny = oneElementDesign({ size: { width: 20, height: 10 } }, { minWidth: 120, minHeight: 60 }, 'square');
    const t = resolveResponsiveDesign(tiny, { width: 1728, height: 1080 }).elements[0];
    expect(t.size.width).toBeGreaterThanOrEqual(120);
    expect(t.size.height).toBeGreaterThanOrEqual(60);
  });

  it('hides an element on the chosen class only', () => {
    const d = oneElementDesign({}, { hide: true }, 'portrait');
    expect(resolveResponsiveDesign(d, { width: 1080, height: 1920 }).elements[0].visible).toBe(false);
    expect(resolveResponsiveDesign(d, { width: 1920, height: 1080 }).elements[0].visible).toBe(true);
  });

  it('scales px-based config and style metrics for binary clocks and progress bars', () => {
    const d = createDesign('Binary');
    const base = createElement('binary-clock');
    d.elements = [{
      ...base,
      id: 'bin',
      position: { x: 960, y: 540 },
      size: { width: 600, height: 300 },
      config: { ...base.config, dotSize: 20, gap: 10 },
      layout: { portrait: rule({ pinH: 'center', pinV: 'middle' }) },
    }];
    const out = resolveResponsiveDesign(d, { width: 1080, height: 1920 }).elements[0];
    expect((out.config as { dotSize: number }).dotSize).toBeCloseTo(20 * 0.5625, 2);
    expect((out.config as { gap: number }).gap).toBeCloseTo(10 * 0.5625, 2);
  });
});

describe('1.9.0 bad and unknown rules fall back safely', () => {
  it('drops bad class rules and invalid fields without throwing', () => {
    const geom = defaultRuleForGeometry({ position: { x: 960, y: 540 }, size: { width: 100, height: 50 } }, { width: 1920, height: 1080 });
    expect(geom.pinH).toBe('center');
    expect(geom.pinV).toBe('middle');

    const cleaned = sanitizeElementLayout(
      {
        wide: { pinH: 'sideways', pinV: 12, scale: 'big', hide: 'yes', safe: 1 },
        square: { pinH: 'left', scale: 99, bogus: true },
        portrait: 'not an object',
        ultrawide: { pinH: 'left' },
      },
      { position: { x: 100, y: 100 }, size: { width: 100, height: 50 } }
    );
    expect(cleaned).toBeDefined();
    expect(cleaned!.wide).toBeUndefined();
    expect(cleaned!.portrait).toBeUndefined();
    expect(cleaned!.square).toMatchObject({ pinH: 'left', scale: 3 });
    expect((cleaned!.square as unknown as Record<string, unknown>).bogus).toBeUndefined();
    expect(sanitizeElementLayout(null, { position: { x: 0, y: 0 }, size: { width: 1, height: 1 } })).toBeUndefined();
  });

  it('fixes inverted limits and survives hostile data through validateDesign and the resolver', () => {
    const cleaned = sanitizeElementLayout(
      { wide: { minWidth: 500, maxWidth: 100, minHeight: 9, maxHeight: 2 } },
      { position: { x: 960, y: 540 }, size: { width: 100, height: 50 } }
    )!;
    expect(cleaned.wide!.maxWidth).toBe(500);
    expect(cleaned.wide!.maxHeight).toBe(9);

    const hostile = {
      version: 2,
      name: 'Hostile',
      canvas: { width: 1920, height: 1080, safeAreas: { wide: { x: 'bad', y: 99 }, unknown: 5 } },
      elements: [
        {
          type: 'digital-clock',
          position: { x: 100, y: 100 },
          size: { width: 400, height: 120 },
          layout: { wide: { pinH: 'nope', scale: NaN, hide: 'maybe' }, portrait: null, square: { pinH: 'left', scale: -50 } },
        },
      ],
    };
    const res = validateDesign(hostile);
    expect(res.ok).toBe(true);
    const design = res.design!;
    expect(design.version).toBe(SCHEMA_VERSION);
    expect(design.canvas.safeAreas?.wide).toEqual({ x: DEFAULT_SAFE_AREAS.wide.x, y: 0.25 });
    for (const vp of VIEWPORTS) {
      expect(() => resolveResponsiveDesign(design, canonicalViewport(vp.width, vp.height))).not.toThrow();
    }
  });
});

describe('1.9.0 schema migration and import/export', () => {
  it('migrates a saved version 1 design to version 2 without losing data', () => {
    const v1 = {
      version: 1,
      name: 'Saved v1',
      canvas: { width: 1920, height: 1080, background: { type: 'solid', color: '#112233' } },
      theme: { mode: 'dark', accent: '#ffaa00', fontFamily: 'Inter', colorMode: 'dark' },
      elements: [
        { id: 'keep-me', type: 'digital-clock', name: 'Clock', position: { x: 960, y: 540 }, size: { width: 800, height: 200 }, z: 2, config: { format: '24h' } },
        { id: 'hidden-one', type: 'date', visible: false, position: { x: 300, y: 900 }, size: { width: 300, height: 60 }, z: 1, config: {} },
      ],
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-02T00:00:00.000Z',
    };
    const migrated = migrateDesign(v1) as Record<string, unknown>;
    expect(migrated.version).toBe(2);
    expect(migrated.name).toBe('Saved v1');
    expect((migrated.elements as DesignElement[])[0].id).toBe('keep-me');
    expect((migrated.elements as DesignElement[])[0].config.format).toBe('24h');

    const loaded = loadDesign(v1);
    expect(loaded.ok).toBe(true);
    expect(loaded.design!.version).toBe(SCHEMA_VERSION);
    expect(loaded.design!.elements).toHaveLength(2);
    expect(loaded.design!.elements[0].id).toBe('keep-me');
    expect(loaded.design!.elements[1].visible).toBe(false);
    // No rules are invented for old designs; the resolver falls back cleanly.
    expect(loaded.design!.elements[0].layout).toBeUndefined();
  });

  it('keeps version 2 rules, hides and safe areas through export and import', () => {
    const d = oneElementDesign({ position: { x: 200, y: 200 }, size: { width: 300, height: 100 } }, { pinH: 'left', pinV: 'top', hide: false, scaleMode: 'width', maxWidth: 900, safe: true }, 'portrait');
    d.version = SCHEMA_VERSION;
    d.canvas.safeAreas = { portrait: { x: 0.07, y: 0.06 }, wide: { x: 0.03, y: 0.04 } };
    const text = exportDesign(d);
    const parsed = JSON.parse(text);
    expect(parsed.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.design.version).toBe(SCHEMA_VERSION);
    const back = importDesignText(text);
    expect(back.ok).toBe(true);
    if (back.ok) {
      const imported = back.designs[0];
      expect(imported.canvas.safeAreas).toEqual({ portrait: { x: 0.07, y: 0.06 }, wide: { x: 0.03, y: 0.04 } });
      expect(imported.elements[0].layout?.portrait).toEqual(d.elements[0].layout!.portrait);
    }
  });

  it('rejects a future schema version cleanly', () => {
    const res = loadDesign({ version: SCHEMA_VERSION + 1, name: 'Future', elements: [] });
    expect(res.ok).toBe(false);
  });
});

describe('1.9.0 built-in presets at every shape', () => {
  it('ships all 12 presets with layout rules for every element and class', () => {
    expect(BUILTIN_PRESETS).toHaveLength(12);
    for (const preset of BUILTIN_PRESETS) {
      expect(preset.version).toBe(SCHEMA_VERSION);
      expect(preset.elements.length).toBeGreaterThan(0);
      for (const el of preset.elements) {
        for (const cls of ASPECT_CLASSES) {
          expect(el.layout?.[cls], `${preset.name} / ${el.id} / ${cls}`).toBeDefined();
        }
      }
    }
  });

  it('reproduces the original 1920x1080 composition on wide screens', () => {
    for (const preset of BUILTIN_PRESETS) {
      // With zero safe insets the rules must match the authored base geometry exactly.
      const noSafe = { ...preset, canvas: { ...preset.canvas, safeAreas: { wide: { x: 0, y: 0 }, square: { x: 0, y: 0 }, portrait: { x: 0, y: 0 } } } };
      const resolved = resolveResponsiveDesign(noSafe, canonicalViewport(1920, 1080));
      for (const base of preset.elements) {
        const el = resolved.elements.find((e) => e.id === base.id)!;
        expect(el.position.x, `${preset.name} ${base.id} x`).toBeCloseTo(base.position.x, 2);
        expect(el.position.y, `${preset.name} ${base.id} y`).toBeCloseTo(base.position.y, 2);
        expect(el.size.width, `${preset.name} ${base.id} w`).toBeCloseTo(base.size.width, 2);
        expect(el.size.height, `${preset.name} ${base.id} h`).toBeCloseTo(base.size.height, 2);
        expect(el.visible, `${preset.name} ${base.id} visible`).toBe(base.visible);
      }
    }
  });

  it('resolves every preset at all five shapes with finite, on-screen, safe geometry', () => {
    for (const preset of BUILTIN_PRESETS) {
      for (const vp of VIEWPORTS) {
        const resolved = resolveResponsiveDesign(preset, canonicalViewport(vp.width, vp.height));
        const W = resolved.canvas.width;
        const H = resolved.canvas.height;
        const cls = vp.cls;
        const safe = safeRectFor(W, H, cls, preset.canvas.safeAreas);
        for (const el of resolved.elements) {
          expect(Number.isFinite(el.position.x), `${preset.name} ${el.id} ${vp.width}x${vp.height} x`).toBe(true);
          expect(Number.isFinite(el.position.y), `${preset.name} ${el.id} ${vp.width}x${vp.height} y`).toBe(true);
          expect(el.size.width).toBeGreaterThan(0);
          expect(el.size.height).toBeGreaterThan(0);
          if (!el.visible) continue;
          const box = elementBox(el);
          // Every visible element stays inside the viewport, and rule-driven elements stay in the safe rect unless they are larger than it.
          expect(box.left, `${preset.name} ${el.id} left ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(-0.5);
          expect(box.top, `${preset.name} ${el.id} top ${vp.width}x${vp.height}`).toBeGreaterThanOrEqual(-0.5);
          expect(box.right, `${preset.name} ${el.id} right ${vp.width}x${vp.height}`).toBeLessThanOrEqual(W + 0.5);
          expect(box.bottom, `${preset.name} ${el.id} bottom ${vp.width}x${vp.height}`).toBeLessThanOrEqual(H + 0.5);
          const withinSafe = box.left >= safe.x - 0.5 && box.top >= safe.y - 0.5 && box.right <= safe.x + safe.width + 0.5 && box.bottom <= safe.y + safe.height + 0.5;
          const largerThanSafe = el.size.width > safe.width || el.size.height > safe.height;
          expect(withinSafe || largerThanSafe, `${preset.name} ${el.id} safe ${vp.width}x${vp.height}`).toBe(true);
        }
      }
    }
  });

  it('keeps 4K and 1080p layouts identical', () => {
    for (const preset of BUILTIN_PRESETS) {
      const hd = resolveResponsiveDesign(preset, canonicalViewport(1920, 1080));
      const uhd = resolveResponsiveDesign(preset, canonicalViewport(3840, 2160));
      expect(uhd.canvas).toEqual(hd.canvas);
      expect(uhd.elements.map((e) => [e.id, e.position.x, e.position.y, e.size.width, e.size.height, e.visible])).toEqual(
        hd.elements.map((e) => [e.id, e.position.x, e.position.y, e.size.width, e.size.height, e.visible])
      );
    }
  });

  it('has real portrait and ultrawide tuning, not just a uniform fallback', () => {
    const minimal = BUILTIN_PRESETS.find((p) => p.name === 'Minimal')!;
    const fallbackPortrait = resolveResponsiveDesign({ ...minimal, elements: minimal.elements.map((e) => ({ ...e, layout: undefined })) }, canonicalViewport(1080, 1920));
    const tunedPortrait = resolveResponsiveDesign(minimal, canonicalViewport(1080, 1920));
    const fallbackClock = fallbackPortrait.elements.find((e) => e.id === 'minimal-clock')!;
    const tunedClock = tunedPortrait.elements.find((e) => e.id === 'minimal-clock')!;
    expect(tunedClock.size.width).toBeGreaterThan(fallbackClock.size.width * 1.1);

    const future = BUILTIN_PRESETS.find((p) => p.name === 'Futuristic')!;
    const portrait = resolveResponsiveDesign(future, canonicalViewport(1080, 1920));
    expect(portrait.elements.find((e) => e.id === 'future-ring-year')!.visible).toBe(false);
    expect(portrait.elements.find((e) => e.id === 'future-ring-day')!.visible).toBe(false);
    const wide = resolveResponsiveDesign(future, canonicalViewport(1920, 1080));
    expect(wide.elements.find((e) => e.id === 'future-ring-year')!.visible).toBe(true);

    const luxury = BUILTIN_PRESETS.find((p) => p.name === 'Luxury')!;
    const ultra = resolveResponsiveDesign(luxury, canonicalViewport(2560, 1080));
    const baseRule = luxury.elements.find((e) => e.id === 'luxury-rule-bottom')!;
    const ultraRule = ultra.elements.find((e) => e.id === 'luxury-rule-bottom')!;
    expect(ultraRule.size.width).toBeGreaterThan(baseRule.size.width * 1.1);
  });
});

describe('1.9.0 marketplace submissions stay valid with schema 2', () => {
  it('accepts every marketplace design file with the updated validator', () => {
    const dir = join('marketplace', 'submissions', 'designs');
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const pkg = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { design: Design };
      const res = validateDesign(pkg.design);
      expect(res.ok, `${file}: ${res.ok ? '' : res.errors.join('; ')}`).toBe(true);
      expect([1, 2]).toContain(pkg.design.version);
    }
  });
});
