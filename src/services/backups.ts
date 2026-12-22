/**
 * Pure backup helpers shared by the storage adapters and the app store.
 * No DOM or Tauri imports here, so every rule is unit-testable.
 */
import type { BackupMeta, BackupReason } from '../schema/types';
import type { PersistedState } from '../storage/state';

/** Deterministic id for a backup taken at `nowMs` for `reason`. */
export function backupId(nowMs: number, reason: BackupReason): string {
  return `backup-${Math.max(0, Math.floor(nowMs))}-${reason}`;
}

/** Keep the newest `keep` items. Lists are stored newest first. */
export function pruneBackups<T extends { meta: BackupMeta }>(items: T[], keep: number): T[] {
  const n = Number.isFinite(keep) ? Math.floor(keep) : 1;
  return items.slice(0, Math.max(1, n));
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
