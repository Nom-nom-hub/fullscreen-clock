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

/**
 * The value a saved-window display picker should show. Legacy numeric slot keys map to the
 * stable key of the display in that slot, so the picker keeps showing the saved display.
 */
export function savedWindowDisplayValue(monitors: MonitorLike[], savedKey: string | null | undefined): string {
  const key = typeof savedKey === 'string' ? savedKey.trim() : '';
  if (!key) return '';
  if (monitors.some((m) => monitorKey(m) === key)) return key;
  const legacyId = Number(key);
  if (Number.isFinite(legacyId)) {
    const byIndex = monitors.find((m) => m.id === legacyId);
    if (byIndex) return monitorKey(byIndex);
  }
  return key;
}

/**
 * Resolve a saved clock window to the display and launch arguments used to open it.
 * Tests and the app both use this so a reordered display is opened by its new slot id.
 */
export function savedWindowRestoreTarget(monitors: MonitorLike[], savedKey: string | null | undefined): { monitor: MonitorLike | null; monitorId: number | null; displayKey: string | null } {
  const monitor = resolveSavedWindowMonitor(monitors, savedKey);
  return { monitor, monitorId: monitor ? monitor.id : null, displayKey: monitor ? `monitor-${monitor.id}` : null };
}

/** The physical display id a saved-window key points at, including legacy numeric keys. */
export function savedWindowTargetId(monitors: MonitorLike[], savedKey: string | null | undefined): number | null {
  const monitor = resolveSavedWindowMonitor(monitors, savedKey);
  return monitor ? monitor.id : null;
}

/**
 * Migrate legacy numeric saved-window keys to stable display keys. Returns the same array
 * when nothing changed, so callers can skip a settings write.
 */
export function migrateSavedWindowKeys<T extends { designId: string; monitorKey: string | null }>(monitors: MonitorLike[], saved: T[]): T[] {
  let changed = false;
  const next = saved.map((w) => {
    const key = typeof w.monitorKey === 'string' ? w.monitorKey.trim() : '';
    if (!key) return w;
    const stable = savedWindowDisplayValue(monitors, key);
    if (stable === key) return w;
    changed = true;
    return { ...w, monitorKey: stable };
  });
  return changed ? next : saved;
}

/**
 * Add or replace a saved clock window for the same design and physical display. A legacy
 * numeric key and the matching stable key count as the same display, so resaving cannot
 * leave two entries that open duplicate windows at launch.
 */
export function upsertSavedWindow<T extends { designId: string; monitorKey: string | null }>(monitors: MonitorLike[], saved: T[], next: T): T[] {
  const targetId = savedWindowTargetId(monitors, next.monitorKey);
  return [
    ...saved.filter((w) => !(w.designId === next.designId && savedWindowTargetId(monitors, w.monitorKey) === targetId)),
    next,
  ];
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
