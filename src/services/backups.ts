/**
 * Pure backup helpers shared by the storage adapters, the backup format and the app store.
 * No DOM or Tauri imports here, so every rule is unit-testable.
 */
import type { BackupMeta, BackupReason, TimerSnapshot } from '../schema/types';
import type { PersistedState } from '../storage/state';

/** Default total size cap for local safety copies, in bytes. Matches settings.backups.maxTotalMB = 50. */
export const DEFAULT_MAX_BACKUP_TOTAL_BYTES = 50 * 1024 * 1024;

/** Deterministic id for a backup taken at `nowMs` for `reason`. */
export function backupId(nowMs: number, reason: BackupReason): string {
  return `backup-${Math.max(0, Math.floor(nowMs))}-${reason}`;
}

/** Total byte cap from the saved MB setting, clamped to 1..500 MB. */
export function maxBackupTotalBytes(maxTotalMB: number | null | undefined): number {
  const mb = Number.isFinite(maxTotalMB) ? Math.floor(Number(maxTotalMB)) : 50;
  return Math.min(500, Math.max(1, mb)) * 1024 * 1024;
}

/**
 * Keep the newest items within both limits: at most `keep` items and at most
 * `maxTotalBytes` total size. The newest item is always kept, even when it alone
 * is over the size cap, so a backup is never silently impossible.
 */
export function pruneBackups<T extends { meta: BackupMeta }>(items: T[], keep: number, maxTotalBytes?: number): T[] {
  const n = Number.isFinite(keep) ? Math.floor(keep) : 1;
  const byCount = items.slice(0, Math.max(1, n));
  if (!maxTotalBytes || !Number.isFinite(maxTotalBytes) || maxTotalBytes <= 0) return byCount;
  const out: T[] = [];
  let total = 0;
  for (const item of byCount) {
    const size = Number.isFinite(item.meta.size) && item.meta.size > 0 ? item.meta.size : 0;
    if (out.length > 0 && total + size > maxTotalBytes) break;
    out.push(item);
    total += size;
  }
  return out;
}

/** Structural check for a persisted state object (designs array + settings object + version 1). */
export function isPersistedStateShaped(v: unknown): v is PersistedState {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return o.version === 1 && Array.isArray(o.designs) && !!o.settings && typeof o.settings === 'object' && !Array.isArray(o.settings);
}

/** First backup payload that has the persisted-state shape, or null. */
export function pickRecoverableBackup(states: Array<PersistedState | null | undefined>): PersistedState | null {
  for (const s of states) if (isPersistedStateShaped(s)) return s;
  return null;
}

/**
 * Automatic backup rule:
 * - off when automatic backups are disabled;
 * - the first backup is taken as soon as automatic backups are on (lastBackupAt is null);
 * - after that, only when there are changes since the last backup and `intervalMinutes` have passed.
 */
export function shouldAutoBackup(lastBackupAt: number | null, nowMs: number, intervalMinutes: number, dirty: boolean, auto: boolean): boolean {
  if (!auto) return false;
  const interval = Math.max(1, Number.isFinite(intervalMinutes) ? intervalMinutes : 15) * 60_000;
  if (lastBackupAt === null || lastBackupAt === undefined || !Number.isFinite(lastBackupAt)) return true;
  if (!dirty) return false;
  return nowMs - lastBackupAt >= interval;
}

export function defaultTimerSnapshot(): TimerSnapshot {
  return {
    stopwatch: { elapsed: 0, laps: [] },
    countdown: { durationMs: 5 * 60_000 },
    pomodoro: { workMin: 25, shortMin: 5, longMin: 15, intervals: 4, completed: 0 },
  };
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

/** Clean a timer snapshot read from saved state or a backup. Bad values fall back safely. */
export function sanitizeTimerSnapshot(raw: unknown): TimerSnapshot {
  const base = defaultTimerSnapshot();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;
  const sw = o.stopwatch && typeof o.stopwatch === 'object' && !Array.isArray(o.stopwatch) ? (o.stopwatch as Record<string, unknown>) : {};
  const cd = o.countdown && typeof o.countdown === 'object' && !Array.isArray(o.countdown) ? (o.countdown as Record<string, unknown>) : {};
  const po = o.pomodoro && typeof o.pomodoro === 'object' && !Array.isArray(o.pomodoro) ? (o.pomodoro as Record<string, unknown>) : {};
  const laps: TimerSnapshot['stopwatch']['laps'] = [];
  if (Array.isArray(sw.laps)) {
    for (let i = 0; i < sw.laps.length && laps.length < 200; i++) {
      const l = sw.laps[i];
      if (!l || typeof l !== 'object' || Array.isArray(l)) continue;
      const r = l as Record<string, unknown>;
      const total = typeof r.total === 'number' && Number.isFinite(r.total) && r.total >= 0 ? r.total : null;
      const split = typeof r.split === 'number' && Number.isFinite(r.split) && r.split >= 0 ? r.split : null;
      if (total === null || split === null) continue;
      laps.push({ index: laps.length + 1, total, split });
    }
  }
  return {
    stopwatch: {
      elapsed: clampNum(sw.elapsed, 0, 24 * 60 * 60 * 1000, 0),
      laps,
    },
    countdown: {
      durationMs: clampNum(cd.durationMs, 1000, 359_999_000, base.countdown.durationMs),
    },
    pomodoro: {
      workMin: clampNum(po.workMin, 1, 90, base.pomodoro.workMin),
      shortMin: clampNum(po.shortMin, 1, 30, base.pomodoro.shortMin),
      longMin: clampNum(po.longMin, 5, 60, base.pomodoro.longMin),
      intervals: clampNum(po.intervals, 2, 8, base.pomodoro.intervals),
      completed: clampNum(po.completed, 0, 10_000, 0),
    },
  };
}
