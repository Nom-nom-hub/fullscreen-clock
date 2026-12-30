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

/** Match an open clock window to a connected display by its recorded identity, then its old slot. */
export function clockWindowMatchesMonitor(
  window: { monitorId?: number | null; displayKey?: string | null },
  monitor: MonitorLike,
): boolean {
  const key = typeof window.displayKey === 'string' ? window.displayKey.trim() : '';
  if (key && !key.startsWith('monitor-')) {
    return key === displayIdentity(monitor) || key === monitorKey(monitor);
  }
  return window.monitorId === monitor.id;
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

/** Sanitized display name used inside the identity fingerprint. */
export function sanitizeDisplayName(name: string | null | undefined): string {
  const clean = String(name ?? '')
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return clean || 'Display';
}

/**
 * Display identity: real name + native size + position in the virtual desktop.
 * Slot numbers are never part of it, so a reordered or reconnected display keeps its design.
 */
export function displayFingerprint(monitor: MonitorLike): string {
  const w = Math.round(Number.isFinite(monitor.width) ? monitor.width : 0);
  const h = Math.round(Number.isFinite(monitor.height) ? monitor.height : 0);
  const x = Math.round(Number.isFinite(monitor.x) ? monitor.x : 0);
  const y = Math.round(Number.isFinite(monitor.y) ? monitor.y : 0);
  return `${sanitizeDisplayName(monitor.name)}-${w}x${h}@${x},${y}`;
}

/** Pre-1.12 key shape (name + size only), kept so old saved assignments still resolve. */
export function displayLegacyKey(monitor: MonitorLike): string {
  return `${sanitizeDisplayName(monitor.name)}-${Math.round(monitor.width)}x${Math.round(monitor.height)}`;
}

/** All old keys that can point at this display: its slot number and the pre-1.12 name + size key. */
export function displayAliases(monitor: MonitorLike): string[] {
  return [String(monitor.id), displayLegacyKey(monitor)];
}

/** Canonical key for display setup storage: the explicit key (already a fingerprint) or a computed fingerprint. */
export function displayIdentity(monitor: MonitorLike): string {
  const key = monitor.key?.trim();
  return key ? key : displayFingerprint(monitor);
}

/** Match a saved key to a connected display by exact identity, then legacy name + size, then old slot number. */
export function matchDisplay(monitors: MonitorLike[], savedKey: string | null | undefined): MonitorLike | null {
  const key = typeof savedKey === 'string' ? savedKey.trim() : '';
  if (!key || !monitors.length) return null;
  const exact = monitors.find((m) => displayIdentity(m) === key) ?? monitors.find((m) => monitorKey(m) === key);
  if (exact) return exact;
  const legacy = monitors.filter((m) => displayLegacyKey(m) === key);
  if (legacy.length === 1) return legacy[0];
  const slot = Number(key);
  if (Number.isInteger(slot) && slot >= 0) {
    const bySlot = monitors.find((m) => m.id === slot);
    if (bySlot) return bySlot;
  }
  // A resolution or layout change alters the fingerprint of the same physical display.
  // Match by the name part only when it points at exactly one connected display.
  const namePart = key.replace(/-\d+x\d+(?:@-?\d+,-?\d+)?(?:-\d+)?$/, '');
  if (namePart) {
    const sameName = monitors.filter((m) => sanitizeDisplayName(m.name) === namePart);
    if (sameName.length === 1) return sameName[0];
  }
  return null;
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
  const match = matchDisplay(monitors, savedKey);
  if (match) return match;
  return monitors.find((m) => m.isPrimary) ?? monitors[0];
}

/**
 * The value a saved-window display picker should show. Legacy numeric slot keys map to the
 * stable key of the display in that slot, so the picker keeps showing the saved display.
 */
export function savedWindowDisplayValue(monitors: MonitorLike[], savedKey: string | null | undefined): string {
  const key = typeof savedKey === 'string' ? savedKey.trim() : '';
  if (!key) return '';
  const match = matchDisplay(monitors, key);
  if (match) return monitorKey(match);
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

/** Saved assignment for a display, including legacy name + size and index-keyed assignments. */
export function assignmentForMonitor(assignments: Record<string, string>, monitor: MonitorLike): string | undefined {
  return assignments[displayIdentity(monitor)]
    ?? assignments[monitorKey(monitor)]
    ?? assignments[displayLegacyKey(monitor)]
    ?? assignments[String(monitor.id)];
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
