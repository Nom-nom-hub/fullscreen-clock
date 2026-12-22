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

  it('shifts saved variant colours and variant accents too', () => {
    const el = createElement('text');
    el.style.color = '#ffb86b';
    const vEl = createElement('text');
    vEl.style.color = '#ffb86b';
    const design = {
      ...createDesign('Variant test'),
      elements: [el],
      variants: [{ id: 'v1', name: 'Evening', elements: [vEl], accent: '#ffb86b', durationSec: 30 }],
    };
    const next = applyAccentChange(design, '#ffb86b', '#4f8cff');
    const vColor = next.variants![0].elements[0].style.color;
    expect(vColor).not.toBe('#ffb86b');
    expect(Math.abs(hue(vColor) - hue('#4f8cff'))).toBeLessThan(4);
    expect(Math.abs(hue(next.variants![0].accent!) - hue('#4f8cff'))).toBeLessThan(4);
  });

  it('handles HSL colours accepted by validation', () => {
    const el = createElement('text');
    el.style.color = 'hsl(30, 100%, 68%)';
    const design = { ...createDesign('HSL test'), elements: [el] };
    const next = applyAccentChange(design, 'hsl(30, 100%, 68%)', 'hsl(220, 100%, 68%)');
    const after = next.elements[0].style.color;
    expect(after).not.toBe(el.style.color);
    expect(parseColor(after)).not.toBeNull();
    expect(Math.abs(hue(after) - 220)).toBeLessThan(4);
  });

  it('shifts muted and near-white chromatic colours but keeps pure labels unchanged', () => {
    const el = createElement('text');
    el.style.color = 'hsl(30, 15%, 86%)';
    el.name = '#ffb86b';
    (el.config as Record<string, unknown>).text = '#ffb86b';
    const design = { ...createDesign('Low saturation'), elements: [el] };
    const next = applyAccentChange(design, '#ffb86b', '#4f8cff');
    expect(next.elements[0].style.color).not.toBe(el.style.color);
    expect(next.elements[0].name).toBe('#ffb86b');
    expect((next.elements[0].config as Record<string, unknown>).text).toBe('#ffb86b');
  });
});

describe('animations keep playing', () => {
  const clockCss = readFileSync(join(root, 'src/styles/clock.css'), 'utf8');
  const appCss = readFileSync(join(root, 'src/styles/app.css'), 'utf8');

  it('pulse, float, breathe and rotate select Loop forever by default and the loop rule sits after them', () => {
    const loopRule = clockCss.match(/\.fsc-el\[data-loop="true"\]\s*\{([^}]*)\}/);
    expect(loopRule?.[1]).toMatch(/animation-iteration-count:\s*infinite/);
    const loopIndex = clockCss.indexOf('.fsc-el[data-loop="true"]');
    for (const type of ['rotate', 'pulse', 'float', 'breathe']) {
      const typeIndex = clockCss.indexOf(`.fsc-el[data-anim="${type}"]`);
      expect(typeIndex).toBeGreaterThan(-1);
      expect(typeIndex).toBeLessThan(loopIndex);
    }
    // No rule may force infinite on these types when the Loop toggle is off.
    expect(clockCss).not.toMatch(/\.fsc-el\[data-anim="(?:rotate|pulse|float|breathe)"\][^{]*\{[^}]*animation-iteration-count:\s*infinite/);
    const inspector = readFileSync(join(root, 'src/editor/Inspector.tsx'), 'utf8');
    expect(inspector).toContain('loop: looping');
  });

  it('reduced-motion CSS does not disable clock element animations or UI transitions', () => {
    expect(appCss).not.toContain('.app *,\n  .app *::before');
    expect(appCss).toContain('Clock animations');
    expect(appCss).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.page\s*\{\s*scroll-behavior:\s*auto;/);
    expect(appCss).toMatch(/\[data-reduced-motion="true"\] \.page\s*\{\s*scroll-behavior:\s*auto;/);
    const rmStart = clockCss.indexOf('/* ---------- Reduced motion ---------- */');
    expect(rmStart).toBeGreaterThan(-1);
    expect(clockCss.slice(rmStart, rmStart + 700)).not.toMatch(/\[data-reduced-motion="true"\] \.fsc-el,/);
  });

  it('paused stages pause background CSS animations and the audio visualizer draw loop', () => {
    expect(clockCss).toMatch(/\.fsc-stage\[data-play="false"\] \.fsc-bg-layer \.blob \{ animation-play-state: paused/);
    const audioSrc = readFileSync(join(root, 'src/clock/elements/AudioVizView.tsx'), 'utf8');
    expect(audioSrc).toContain('if (playing) raf = requestAnimationFrame(draw)');
    const stageSrc = readFileSync(join(root, 'src/clock/Stage.tsx'), 'utf8');
    expect(stageSrc).toContain('playing={playing}');
    const elementSrc = readFileSync(join(root, 'src/clock/ElementView.tsx'), 'utf8');
    expect(elementSrc).toContain('<AudioVizView el={el} playing={playing} />');
  });
});
