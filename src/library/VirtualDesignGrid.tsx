import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import type { Design } from '../schema/types';
import {
  estimateCardHeight,
  gridColumns,
  virtualGridWindow,
  VIRTUAL_FALLBACK_GAP,
  VIRTUAL_OVERSCAN_ROWS,
} from './virtualGrid';

interface Props {
  designs: Design[];
  renderCard: (design: Design) => ReactNode;
}

interface Metrics {
  columns: number;
  gap: number;
  rowHeight: number;
  width: number;
}

interface Range {
  startRow: number;
  endRow: number;
  totalHeight: number;
  focusRow: number | null;
}

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

function focusableIn(card: Element): HTMLElement[] {
  return Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('disabled') && el.tabIndex !== -1
  );
}

function cardById(root: HTMLElement, id: string): HTMLElement | null {
  return Array.from(root.querySelectorAll<HTMLElement>('.design-card')).find((el) => el.dataset.designId === id) ?? null;
}

/**
 * Windowed Library grid. Renders only the rows on screen plus a small buffer, while keeping
 * the full height in the scroll container so the last row is reachable.
 */
export function VirtualDesignGrid({ designs, renderCard }: Props) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<Metrics>(() => ({
    columns: 4,
    gap: VIRTUAL_FALLBACK_GAP,
    rowHeight: estimateCardHeight(310),
    width: 0,
  }));
  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;
  const [range, setRange] = useState<Range>({ startRow: 0, endRow: Math.min(2, Math.ceil(Math.max(1, designs.length) / 4) - 1), totalHeight: 0, focusRow: null });
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const rafRef = useRef<number | null>(null);
  const pendingFocusRef = useRef<{ id: string; edge: 'first' | 'last' } | null>(null);

  const pageOf = (): HTMLElement | null => {
    const el = gridRef.current;
    return (el?.closest('.page') as HTMLElement | null) ?? null;
  };

  const measure = useCallback(() => {
    const el = gridRef.current;
    if (!el) return;
    const width = el.clientWidth || el.getBoundingClientRect().width;
    if (!width) return;
    const style = getComputedStyle(el);
    const gap = Number.parseFloat(style.columnGap) || VIRTUAL_FALLBACK_GAP;
    const narrow = typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;
    const columns = gridColumns(width, gap, narrow);
    const cardWidth = Math.max(1, (width - gap * (columns - 1)) / columns);
    const card = el.querySelector<HTMLElement>('.design-card');
    const measured = card ? card.getBoundingClientRect().height : 0;
    const rowHeight = measured > 0 ? measured : estimateCardHeight(cardWidth);
    setMetrics((prev) => {
      if (
        prev.columns === columns &&
        Math.abs(prev.gap - gap) < 0.01 &&
        Math.abs(prev.rowHeight - rowHeight) < 0.5 &&
        Math.abs(prev.width - width) < 0.5
      ) {
        return prev;
      }
      return { columns, gap, rowHeight, width };
    });
  }, []);

  const updateRange = useCallback(() => {
    const el = gridRef.current;
    if (!el) return;
    const m = metricsRef.current;
    const pageEl = pageOf();
    const isPage = !!pageEl;
    const scroller: HTMLElement | Window = pageEl ?? window;
    const scrollTop = isPage ? pageEl!.scrollTop : window.scrollY;
    const viewportHeight = isPage ? pageEl!.clientHeight : window.innerHeight;
    const scrollerTop = isPage ? pageEl!.getBoundingClientRect().top : 0;
    const gridTop = isPage ? el.getBoundingClientRect().top - scrollerTop + scrollTop : el.getBoundingClientRect().top + scrollTop;
    const win = virtualGridWindow({
      count: designs.length,
      columns: m.columns,
      rowHeight: m.rowHeight,
      gap: m.gap,
      scrollTop,
      viewportHeight,
      gridTop,
      overscan: VIRTUAL_OVERSCAN_ROWS,
    });
    // Keep the row that holds keyboard focus mounted, so focus is not lost during a scroll.
    let focusRow: number | null = null;
    const active = document.activeElement as HTMLElement | null;
    const activeCard = active?.closest?.('.design-card') as HTMLElement | null;
    if (activeCard && el.contains(activeCard) && activeCard.dataset.designId) {
      const index = designs.findIndex((d) => d.id === activeCard.dataset.designId);
      if (index >= 0) focusRow = Math.floor(index / Math.max(1, m.columns));
    }
    if (win.startRow === -1) {
      setRange({ startRow: 0, endRow: -1, totalHeight: 0, focusRow: null });
      return;
    }
    setRange((prev) => {
      const nextStart = win.startRow;
      const nextEnd = win.endRow;
      if (
        prev.startRow === nextStart &&
        prev.endRow === nextEnd &&
        Math.abs(prev.totalHeight - win.totalHeight) < 0.5 &&
        prev.focusRow === focusRow
      ) {
        return prev;
      }
      return { startRow: nextStart, endRow: nextEnd, totalHeight: win.totalHeight, focusRow };
    });
    void scroller;
  }, [designs]);

  // Measure before the first paint so the first screen already uses the real column count.
  useLayoutEffect(() => {
    measure();
    updateRange();
  }, [measure, updateRange, designs.length, metrics.columns, metrics.rowHeight, metrics.gap]);

  // Re-measure when the grid width changes (window resize, sidebar toggle, font load).
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const onResize = () => {
      measure();
      updateRange();
    };
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (Math.abs((el.clientWidth || 0) - metricsRef.current.width) >= 0.5) onResize();
      });
      ro.observe(el);
    }
    window.addEventListener('resize', onResize);
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => onResize()).catch(() => undefined);
    }
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
    };
  }, [measure, updateRange]);

  // Track the height of the first rendered card if fonts or content change it.
  useEffect(() => {
    const el = gridRef.current;
    const card = el?.querySelector<HTMLElement>('.design-card');
    if (!card || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const h = card.getBoundingClientRect().height;
      if (h > 0 && Math.abs(h - metricsRef.current.rowHeight) > 0.5) {
        setMetrics((prev) => ({ ...prev, rowHeight: h }));
      }
    });
    ro.observe(card);
    return () => ro.disconnect();
  }, [range.startRow, range.endRow, metrics.columns]);

  // One passive scroll listener, updated at most once per animation frame.
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const pageEl = el.closest('.page') as HTMLElement | null;
    const onScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        updateRange();
      });
    };
    const target: HTMLElement | Window = pageEl ?? window;
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      target.removeEventListener('scroll', onScroll);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [updateRange]);

  // Focus the requested card after a Tab at the edge of the rendered window.
  useEffect(() => {
    const pending = pendingFocusRef.current;
    const el = gridRef.current;
    if (!pending || !el) return;
    const card = cardById(el, pending.id);
    if (!card) return;
    pendingFocusRef.current = null;
    const list = focusableIn(card);
    const target = pending.edge === 'last' ? list[list.length - 1] : list[0];
    target?.focus();
  }, [range.startRow, range.endRow, range.focusRow]);

  const focusRowIntoView = (index: number) => {
    const el = gridRef.current;
    if (!el) return;
    const pageEl = pageOf();
    const m = metricsRef.current;
    const row = Math.floor(index / Math.max(1, m.columns));
    const stride = m.rowHeight + m.gap;
    const scrollTop = pageEl ? pageEl.scrollTop : window.scrollY;
    const viewportHeight = pageEl ? pageEl.clientHeight : window.innerHeight;
    const scrollerTop = pageEl ? pageEl.getBoundingClientRect().top : 0;
    const gridTop = pageEl ? el.getBoundingClientRect().top - scrollerTop + scrollTop : el.getBoundingClientRect().top + scrollTop;
    const rowTop = gridTop + row * stride;
    const rowBottom = rowTop + m.rowHeight;
    let nextTop = scrollTop;
    if (rowBottom > scrollTop + viewportHeight - 24) nextTop = rowBottom - viewportHeight + 64;
    if (rowTop < scrollTop + 24) nextTop = rowTop - 40;
    nextTop = Math.max(0, nextTop);
    if (pageEl) pageEl.scrollTop = nextTop;
    else window.scrollTo(0, nextTop);
    updateRange();
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = gridRef.current;
    const active = document.activeElement as HTMLElement | null;
    if (!el || !active || !el.contains(active)) return;
    const card = active.closest('.design-card') as HTMLElement | null;
    if (!card?.dataset.designId) return;
    const index = designs.findIndex((d) => d.id === card.dataset.designId);
    if (index < 0) return;
    const list = focusableIn(card);
    if (list.length === 0) return;
    const atEdge = e.shiftKey ? active === list[0] : active === list[list.length - 1];
    if (!atEdge) return;
    const nextIndex = e.shiftKey ? index - 1 : index + 1;
    if (nextIndex < 0 || nextIndex >= designs.length) return;
    const nextId = designs[nextIndex].id;
    // If the next card is already rendered, let the browser move focus normally.
    if (cardById(el, nextId)) return;
    e.preventDefault();
    pendingFocusRef.current = { id: nextId, edge: e.shiftKey ? 'last' : 'first' };
    focusRowIntoView(nextIndex);
  };

  const m = metrics;
  const totalRows = Math.ceil(designs.length / Math.max(1, m.columns));
  const rowIndices: number[] = [];
  if (range.endRow >= range.startRow) {
    for (let r = range.startRow; r <= range.endRow; r++) rowIndices.push(r);
    if (range.focusRow !== null && range.focusRow >= 0 && range.focusRow < totalRows && !rowIndices.includes(range.focusRow)) {
      rowIndices.push(range.focusRow);
      rowIndices.sort((a, b) => a - b);
    }
  }
  const totalHeight =
    range.totalHeight ||
    (totalRows > 0 ? totalRows * m.rowHeight + (totalRows - 1) * m.gap : 0);

  return (
    <div
      ref={gridRef}
      className="design-grid design-grid-virtual"
      style={{ height: totalHeight }}
      onKeyDown={onKeyDown}
    >
      {rowIndices.map((row) => {
        const start = row * m.columns;
        const items = designs.slice(start, start + m.columns);
        return (
          <div
            key={row}
            className="design-row"
            style={{
              position: 'absolute',
              top: row * (m.rowHeight + m.gap),
              left: 0,
              right: 0,
              display: 'grid',
              gridTemplateColumns: `repeat(${Math.max(1, m.columns)}, minmax(0, 1fr))`,
              gap: m.gap,
            }}
          >
            {items.map((d) => renderCard(d))}
          </div>
        );
      })}
    </div>
  );
}
