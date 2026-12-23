import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gridColumns, virtualGridWindow, VIRTUAL_OVERSCAN_ROWS } from '../src/library/virtualGrid';
import { summarizeFrames } from '../src/services/perf';

describe('performance frame summary', () => {
  it('handles an empty or invalid sample list', () => {
    expect(summarizeFrames([])).toEqual({ fps: 0, avgFrameMs: 0, worstFrameMs: 0, longFrames: 0 });
    expect(summarizeFrames([0, -5, Number.NaN])).toEqual({ fps: 0, avgFrameMs: 0, worstFrameMs: 0, longFrames: 0 });
  });

  it('computes fps from the average frame time', () => {
    const s = summarizeFrames([16, 16, 16, 16]);
    expect(s.fps).toBeCloseTo(62.5, 1);
    expect(s.avgFrameMs).toBeCloseTo(16, 5);
    expect(s.worstFrameMs).toBeCloseTo(16, 5);
    expect(s.longFrames).toBe(0);
  });

  it('counts frames slower than 34 ms and reports the worst frame', () => {
    const s = summarizeFrames([10, 20, 40, 50, 100]);
    expect(s.worstFrameMs).toBe(100);
    expect(s.longFrames).toBe(3);
    expect(s.avgFrameMs).toBe(44);
    expect(s.fps).toBeCloseTo(22.7, 1);
  });

  it('rounds to one decimal place', () => {
    const s = summarizeFrames([15, 16, 17]);
    expect(s.avgFrameMs).toBe(16);
    expect(Number.isInteger(s.fps * 10)).toBe(true);
    expect(Number.isInteger(s.worstFrameMs * 10)).toBe(true);
  });
});

describe('virtual Library grid guards', () => {
  const windowAt = (scrollTop: number, totalHeight = 0) =>
    virtualGridWindow({
      count: 211,
      columns: gridColumns(1282.8, 18.4),
      rowHeight: 292.5,
      gap: 18.4,
      scrollTop,
      viewportHeight: 900,
      gridTop: 345.9,
      overscan: VIRTUAL_OVERSCAN_ROWS,
    });

  it('renders only the visible rows plus a small buffer for a 211-card library', () => {
    expect(gridColumns(1282.8, 18.4)).toBe(4);
    const top = windowAt(0);
    expect(top.totalRows).toBe(53);
    expect(top.startRow).toBe(0);
    const rowsShown = top.endRow - top.startRow + 1;
    expect(rowsShown).toBeLessThanOrEqual(2 + VIRTUAL_OVERSCAN_ROWS + 1);
    expect(rowsShown * 4).toBeLessThan(211);
  });

  it('keeps the last row reachable at the bottom of the scroll range', () => {
    const top = windowAt(0);
    const bottom = windowAt(top.totalHeight + 48 - 900);
    expect(bottom.endRow).toBe(52);
    expect(bottom.startRow).toBeGreaterThan(40);
    expect(bottom.totalHeight).toBe(top.totalHeight);
  });

  it('Library mounts cards through VirtualDesignGrid instead of rendering every card at once', () => {
    const library = readFileSync('src/library/Library.tsx', 'utf8');
    expect(library).toContain('<VirtualDesignGrid');
    expect(library).not.toMatch(/\.map\(\(d\)\s*=>\s*renderDesignCard/);
    expect(library).not.toContain('visible.map((d) => renderDesignCard');
    const grid = readFileSync('src/library/VirtualDesignGrid.tsx', 'utf8');
    expect(grid).toContain('virtualGridWindow');
    expect(grid).toContain('designs.slice(');
    expect(grid).not.toContain('designs.map(');
  });
});
