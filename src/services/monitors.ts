/**
 * Monitor logic shared by the frontend and mirrored by the Rust shell.
 * Pure functions so the placement rules can be unit-tested without Windows.
 */

export interface MonitorLike {
  id: number;
  name: string;
  width: number; // physical pixels
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
  x: number; // virtual-desktop origin, physical pixels
  y: number;
  virtual?: boolean;
}

export interface Placement {
  monitorId: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fullscreen: boolean;
  borderless: boolean;
}

/** Which design should open on a monitor: explicit assignment, else the default design. */
export function designForMonitor(monitorId: number, assignments: Record<string, string>, defaultDesignId: string | null): string | null {
  return assignments[String(monitorId)] ?? defaultDesignId ?? null;
}

/** Choose the display for a present request. Unknown ids fall back to the primary display. */
export function resolveClockMonitor(monitors: MonitorLike[], requestedId: number | null | undefined): MonitorLike | null {
  if (!monitors.length) return null;
  if (requestedId !== null && requestedId !== undefined) {
    const hit = monitors.find((m) => m.id === requestedId);
    if (hit) return hit;
  }
  return monitors.find((m) => m.isPrimary) ?? monitors[0];
}

/** Find a real (non-virtual) monitor assigned to a design, if any. */
export function assignedMonitorFor(monitors: MonitorLike[], assignments: Record<string, string>, designId: string): MonitorLike | null {
  return monitors.find((m) => !m.virtual && assignments[String(m.id)] === designId) ?? null;
}

/**
 * Fullscreen placement on one display. A clock window covers exactly its monitor's
 * physical pixel rectangle (independent of resolution, DPI scale and ordering).
 */
export function placeOnMonitor(monitor: MonitorLike): Placement {
  return {
    monitorId: monitor.id,
    x: Math.round(monitor.x),
    y: Math.round(monitor.y),
    width: Math.round(monitor.width),
    height: Math.round(monitor.height),
    fullscreen: true,
    borderless: true,
  };
}

/** Logical (CSS px) size the design should be rendered at inside a monitor of the given physical size and scale. */
export function logicalViewport(monitor: MonitorLike, designWidth: number, designHeight: number): { scale: number; offsetX: number; offsetY: number } {
  const cssW = monitor.width / Math.max(0.1, monitor.scaleFactor);
  const cssH = monitor.height / Math.max(0.1, monitor.scaleFactor);
  const scale = Math.max(cssW / designWidth, cssH / designHeight);
  return { scale, offsetX: (cssW - designWidth * scale) / 2, offsetY: (cssH - designHeight * scale) / 2 };
}

/**
 * After a display change (disconnect / reorder / resolution change), keep assignments
 * keyed to displays that still exist and drop clock windows for missing displays.
 */
export function reconcileAssignments(monitors: MonitorLike[], assignments: Record<string, string>): { assignments: Record<string, string>; removed: string[] } {
  const alive = new Set(monitors.map((m) => String(m.id)));
  const next: Record<string, string> = {};
  const removed: string[] = [];
  for (const [key, designId] of Object.entries(assignments)) {
    if (alive.has(key)) next[key] = designId;
    else removed.push(key);
  }
  return { assignments: next, removed };
}
