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
  /** Stable assignment identity, so assignments follow the display and not its enumeration slot. */
  key?: string;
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

/** Display choices for a saved clock window. One display shows its own name once, not a duplicate primary entry. */
export function savedWindowDisplayOptions(monitors: MonitorLike[]): { value: string; label: string }[] {
  if (monitors.length <= 1) return [{ value: '', label: monitors[0]?.name || 'This display' }];
  return [{ value: '', label: 'Primary display' }, ...monitors.map((m) => ({ value: monitorKey(m), label: m.name }))];
}

/** Show the per-monitor manager and Library display pickers only when more than one display is present. */
export function showPerMonitorUI(monitors: MonitorLike[]): boolean {
  return monitors.length > 1;
}

/** Assignment key for a display: its stable identity when available, else its session index. */
export function monitorKey(monitor: MonitorLike): string {
  const key = monitor.key?.trim();
  return key ? key : String(monitor.id);
}

/**
 * Resolve the display saved for a clock window. New saves use the stable display key;
 * legacy saves used the enumeration slot id, which still resolves while that slot exists.
 */
export function resolveSavedWindowMonitor(monitors: MonitorLike[], savedKey: string | null | undefined): MonitorLike | null {
  if (!monitors.length) return null;
  const key = typeof savedKey === 'string' ? savedKey.trim() : '';
  if (key) {
    const byKey = monitors.find((m) => monitorKey(m) === key);
    if (byKey) return byKey;
    const legacyId = Number(key);
    if (Number.isFinite(legacyId)) {
      const byIndex = monitors.find((m) => m.id === legacyId);
      if (byIndex) return byIndex;
    }
  }
  return monitors.find((m) => m.isPrimary) ?? monitors[0];
}

/** Picker value for a saved clock window: stable display key, or its legacy slot id mapped to that key. */
export function savedWindowDisplayValue(monitors: MonitorLike[], savedKey: string | null | undefined): string {
  if (monitors.length <= 1) return '';
  const key = typeof savedKey === 'string' ? savedKey.trim() : '';
  if (!key) return '';
  const byKey = monitors.find((m) => monitorKey(m) === key);
  if (byKey) return monitorKey(byKey);
  const legacyId = Number(key);
  if (Number.isFinite(legacyId)) {
    const byIndex = monitors.find((m) => m.id === legacyId);
    if (byIndex) return monitorKey(byIndex);
  }
  return key;
}

/** Saved assignment for a display, including legacy index-keyed assignments until they are migrated. */
export function assignmentForMonitor(assignments: Record<string, string>, monitor: MonitorLike): string | undefined {
  return assignments[monitorKey(monitor)] ?? assignments[String(monitor.id)];
}

/** Which design should open on a monitor: explicit assignment, else the default design. */
export function designForMonitor(monitorId: number, assignments: Record<string, string>, defaultDesignId: string | null, key?: string): string | null {
  const stable = key?.trim();
  return (stable ? assignments[stable] : undefined) ?? assignments[String(monitorId)] ?? defaultDesignId ?? null;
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
  return monitors.find((m) => !m.virtual && assignmentForMonitor(assignments, m) === designId) ?? null;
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
 * After a display change (disconnect / reorder / resolution change), keep every saved
 * assignment. Displays that are temporarily absent keep their design so it comes back
 * when they reconnect; legacy index keys are migrated to stable monitor keys.
 */
export function reconcileAssignments(monitors: MonitorLike[], assignments: Record<string, string>): { assignments: Record<string, string>; removed: string[] } {
  const next: Record<string, string> = {};
  const legacyKeys = new Map<string, string>();
  for (const m of monitors) {
    const key = monitorKey(m);
    const index = String(m.id);
    if (key !== index) legacyKeys.set(index, key);
  }
  for (const [key, designId] of Object.entries(assignments)) {
    const target = legacyKeys.get(key) ?? key;
    if (!(target in next)) next[target] = designId;
  }
  return { assignments: next, removed: [] };
}
