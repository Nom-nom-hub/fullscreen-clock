import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDesign, createElement, defaultBackground } from '../src/schema/defaults';
import { applyAccentChange } from '../src/editor/accent';
import { parseColor, rgbToHsl } from '../src/clock/palette';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function hue(color: string): number {
  const c = parseColor(color)!;
  return rgbToHsl(c.r, c.g, c.b)[0];
}

describe('accent colour changes the design', () => {
  it('rotates chromatic element colours and leaves background and neutrals alone', () => {
    const base = createDesign('Accent test');
    const el = createElement('text');
    el.style.color = '#ffb86b';
    el.style.glow.enabled = true;
    el.style.glow.color = '#ffb86b';
    const design = {
      ...base,
      canvas: { ...base.canvas, background: defaultBackground() },
      elements: [el],
      theme: { accent: '#ffb86b' },
    };
    const before = design.canvas.background.color;
    const next = applyAccentChange(design, '#ffb86b', '#4f8cff');
    expect(next.theme.accent).toBe('#4f8cff');
    expect(next.canvas.background).toEqual(design.canvas.background);
    expect(next.canvas.background.color).toBe(before);
    const after = next.elements[0].style.color;
    expect(after).not.toBe('#ffb86b');
    expect(Math.abs(hue(after) - hue('#4f8cff'))).toBeLessThan(4);
    expect(Math.abs(hue(next.elements[0].style.glow.color) - hue('#4f8cff'))).toBeLessThan(4);
    expect(next.elements[0].style.fontFamily).toBe(el.style.fontFamily);
  });

  it('does not change pure white or black text', () => {
    const el = createElement('text');
    el.style.color = '#ffffff';
    const design = { ...createDesign('Neutral'), elements: [el] };
    const next = applyAccentChange(design, '#ffb86b', '#4f8cff');
    expect(next.elements[0].style.color).toBe('#ffffff');
  });

  it('applying the old accent back restores the original colours', () => {
    const el = createElement('text');
    el.style.color = '#5ad2d0';
    const design = { ...createDesign('Round trip'), elements: [el] };
    const shifted = applyAccentChange(design, '#ffb86b', '#4f8cff');
    const back = applyAccentChange(shifted, '#4f8cff', '#ffb86b');
    const restored = parseColor(back.elements[0].style.color)!;
    expect(Math.abs(hue(back.elements[0].style.color) - hue('#5ad2d0'))).toBeLessThan(4);
    expect(restored.r + restored.g + restored.b).toBeGreaterThan(0);
  });
});

describe('animations keep playing', () => {
  const clockCss = readFileSync(join(root, 'src/styles/clock.css'), 'utf8');
  const appCss = readFileSync(join(root, 'src/styles/app.css'), 'utf8');

  it('pulse, float, breathe and rotate loop forever', () => {
    expect(clockCss).toMatch(/\.fsc-el\[data-anim="rotate"\][\s\S]{0,400}animation-iteration-count:\s*infinite/);
    for (const type of ['rotate', 'pulse', 'float', 'breathe']) {
      expect(clockCss).toContain(`.fsc-el[data-anim="${type}"]`);
    }
  });

  it('reduced-motion CSS does not disable clock element animations or UI transitions', () => {
    expect(appCss).not.toContain('.app *,\n  .app *::before');
    expect(appCss).toContain('Clock animations');
  });
});
