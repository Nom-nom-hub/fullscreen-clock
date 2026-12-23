/**
 * App-level full backup helpers: gather the current setup, build the backup file
 * and inspect a chosen file against the current library before anything changes.
 */
import {
  backupFileName,
  backupName,
  countBackupPayload,
  describeBackupCounts,
  exportFullBackup,
  formatByteSize,
  inspectFullBackup,
  type BackupCounts,
  type BackupInspection,
  type BackupPayload,
} from '../schema/backup';
import { portableTextByteLength } from '../schema/portable';
import { appStore, type AppState } from '../store/appStore';
import { utilities } from './timers';

/** Gather everything that makes the app theirs from the live store and timers. */
export function backupPayloadFromState(state: Pick<AppState, 'designs' | 'playlists' | 'collections' | 'favorites' | 'history' | 'components' | 'marketplace' | 'alarms' | 'settings'>): BackupPayload {
  return {
    designs: state.designs.filter((d) => d.origin !== 'builtin'),
    playlists: state.playlists,
    collections: state.collections,
    favorites: state.favorites,
    history: state.history,
    components: state.components,
    marketplace: state.marketplace,
    alarms: state.alarms,
    settings: state.settings,
    timers: utilities.snapshot(),
  };
}

export interface FullBackupBuild {
  text: string;
  name: string;
  fileName: string;
  bytes: number;
  sizeLabel: string;
  counts: BackupCounts;
  summary: string[];
}

/** Current full backup text, its plain summary and its size. */
export function buildFullBackup(state: Pick<AppState, 'designs' | 'playlists' | 'collections' | 'favorites' | 'history' | 'components' | 'marketplace' | 'alarms' | 'settings'> = appStore.state, now = new Date()): FullBackupBuild {
  const payload = backupPayloadFromState(state);
  const text = exportFullBackup(payload, { now, name: backupName(now) });
  const bytes = portableTextByteLength(text);
  const counts = countBackupPayload(payload);
  return {
    text,
    name: backupName(now),
    fileName: backupFileName(now),
    bytes,
    sizeLabel: formatByteSize(bytes),
    counts,
    summary: describeBackupCounts(counts),
  };
}

/** Preview a full backup file against a library (the current one by default). Never changes anything. */
export function previewFullBackup(text: string, designs: Pick<AppState, 'designs'>['designs'] = appStore.state.designs): BackupInspection {
  return inspectFullBackup(text, {
    existingDesignIds: designs.map((d) => d.id),
    existingDesignNames: designs.map((d) => d.name),
  });
}

export type { BackupCounts, BackupInspection, BackupPayload };
export { formatByteSize };
