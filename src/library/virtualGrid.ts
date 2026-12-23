/** Pure layout math for the virtual Library grid. */
export const VIRTUAL_OVERSCAN_ROWS = 2;
export const VIRTUAL_MIN_CARD_WIDTH = 280; // 17.5rem at the default 16px root
export const VIRTUAL_FALLBACK_GAP = 18.4; // 1.15rem
export const VIRTUAL_CARD_BODY_HEIGHT = 120; // name, meta and footer below the 16:9 preview

export interface VirtualGridWindow {
  startRow: number;
  endRow: number;
  totalRows: number;
  totalHeight: number;
}

export function gridColumns(width: number, gap: number, narrow = false): number {
  if (narrow || !Number.isFinite(width) || width <= 0) return 1;
  const stride = VIRTUAL_MIN_CARD_WIDTH + gap;
  return Math.max(1, Math.floor((width + gap) / stride));
}

export function estimateCardHeight(cardWidth: number): number {
  return Math.max(1, cardWidth * (9 / 16) + VIRTUAL_CARD_BODY_HEIGHT);
}

export function virtualGridWindow({
  count,
  columns,
  rowHeight,
  gap,
  scrollTop,
  viewportHeight,
  gridTop,
  overscan = VIRTUAL_OVERSCAN_ROWS,
}: {
  count: number;
  columns: number;
  rowHeight: number;
  gap: number;
  scrollTop: number;
  viewportHeight: number;
  gridTop: number;
  overscan?: number;
}): VirtualGridWindow {
  const cols = Math.max(1, columns);
  const totalRows = count > 0 ? Math.ceil(count / cols) : 0;
  if (totalRows === 0) return { startRow: 0, endRow: -1, totalRows: 0, totalHeight: 0 };
  const height = Math.max(1, rowHeight);
  const stride = height + Math.max(0, gap);
  const totalHeight = totalRows * height + (totalRows - 1) * Math.max(0, gap);
  const viewTop = Math.max(0, scrollTop - gridTop);
  const viewBottom = Math.max(0, scrollTop + Math.max(0, viewportHeight) - gridTop);
  let first: number;
  let last: number;
  if (viewBottom <= 0) {
    first = 0;
    last = 0;
  } else if (viewTop >= totalHeight) {
    first = totalRows - 1;
    last = totalRows - 1;
  } else {
    first = Math.min(totalRows - 1, Math.floor(viewTop / stride));
    last = Math.min(totalRows - 1, Math.floor(Math.max(0, viewBottom - 0.01) / stride));
    if (last < first) last = first;
  }
  return {
    startRow: Math.max(0, first - overscan),
    endRow: Math.min(totalRows - 1, last + overscan),
    totalRows,
    totalHeight,
  };
}
