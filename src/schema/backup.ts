/**
 * Full backup file format for 1.13.0. One `.fscbackup` file carries everything that
 * makes the app yours: designs, collections, playlists, per-display setup and display
 * identities, settings, alarms and timers. It uses the same envelope rules as `.fsc`
 * share files: clear name, app version, schema version and a SHA-256 checksum.
 */
import { APP_VERSION, SHARE_FORMAT, SHARE_FORMAT_VERSION, checksumForEnvelope } from './share';
import { MAX_PORTABLE_FILE_BYTES, portableTextByteLength } from './portable';
import type {
  Alarm,
  Collection,
  Design,
  DesignPlaylist,
  DesignVersion,
  MarketplaceData,
  ReusableComponent,
  Settings,
  TimerSnapshot,
} from './types';
import { STATE_SCHEMA_VERSION } from '../services/playlist';

export const BACKUP_EXTENSION = 'fscbackup';
export const BACKUP_FORMAT_VERSION = SHARE_FORMAT_VERSION;

/** Everything a full backup carries, apart from built-in presets (they ship with the app). */
export interface BackupPayload {
  designs: Design[];
  playlists: DesignPlaylist[];
  collections: Collection[];
  favorites: string[];
  history: DesignVersion[];
  components: ReusableComponent[];
  marketplace: MarketplaceData;
  alarms: Alarm[];
  settings: Settings;
  timers: TimerSnapshot;
}

export interface FscBackupEnvelope {
  app: 'fullscreen-clock';
  format: typeof SHARE_FORMAT;
  formatVersion: number;
  kind: 'backup';
  name: string;
  appVersion: string;
  schemaVersion: number;
  exportedAt: string;
  checksum: string;
  state: BackupPayload;
}

export interface BackupCounts {
  designs: number;
  playlists: number;
  collections: number;
  alarms: number;
  displays: number;
  favorites: number;
  history: number;
  components: number;
  hasSettings: boolean;
  hasTimers: boolean;
  /** Designs in the file that are not in the current library (when a library was provided). */
  newDesigns?: number;
  /** Designs in the file that already exist in the current library. */
  existingDesigns?: number;
}

export interface BackupInspectionOk {
  ok: true;
  name: string;
  appVersion: string;
  schemaVersion: number;
  formatVersion: number;
  exportedAt: string;
  size: number;
  checksum: string;
  checksumPresent: boolean;
  checksumValid: boolean;
  newerSchema: boolean;
  canRestore: boolean;
  warnings: string[];
  counts: BackupCounts;
  summary: string[];
  payload: BackupPayload | null;
}

export interface BackupInspectionError {
  ok: false;
  error: string;
  size: number;
}

export type BackupInspection = BackupInspectionOk | BackupInspectionError;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function localDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Clear name stored inside the backup file. */
export function backupName(date = new Date()): string {
  return `Fullscreen Clock backup ${localDate(date)}`;
}

/** Suggested file name for a full backup. */
export function backupFileName(date = new Date()): string {
  return `fullscreen-clock-backup-${localDate(date)}.${BACKUP_EXTENSION}`;
}

export function formatByteSize(bytes: number): string {
  const n = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) {
    const kb = n / 1024;
    return `${kb >= 100 || kb % 1 === 0 ? Math.round(kb) : kb.toFixed(1)} KB`;
  }
  const mb = n / (1024 * 1024);
  return `${mb >= 10 || mb % 1 === 0 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** Count what a backup holds, including saved displays and display identities. */
export function countBackupPayload(raw: unknown, library?: { ids?: Iterable<string>; names?: Iterable<string> }): BackupCounts {
  const state = isObj(raw) ? raw : {};
  const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const designs = arr(state.designs);
  const settings = isObj(state.settings) ? state.settings : {};
  const monitors = isObj(settings.monitors) ? (settings.monitors as Record<string, unknown>) : {};
  const displayKeys = new Set<string>();
  for (const d of arr(monitors.knownDisplays)) {
    if (isObj(d) && typeof d.key === 'string' && d.key.trim()) displayKeys.add(d.key.trim());
  }
  for (const mapKey of ['assignments', 'playlists', 'parked', 'overrides', 'dayNight']) {
    const m = monitors[mapKey];
    if (isObj(m)) for (const key of Object.keys(m)) if (key.trim()) displayKeys.add(key.trim());
  }
  const counts: BackupCounts = {
    designs: designs.length,
    playlists: arr(state.playlists).length,
    collections: arr(state.collections).length,
    alarms: arr(state.alarms).length,
    displays: displayKeys.size,
    favorites: arr(state.favorites).length,
    history: arr(state.history).length,
    components: arr(state.components).length,
    hasSettings: isObj(state.settings),
    hasTimers: isObj(state.timers),
  };
  if (library) {
    const ids = new Set(library.ids ?? []);
    const names = new Set(Array.from(library.names ?? []).map((n) => String(n).trim().toLowerCase()));
    let fresh = 0;
    let existing = 0;
    for (const d of designs) {
      if (!isObj(d)) continue;
      const id = typeof d.id === 'string' ? d.id : '';
      const name = typeof d.name === 'string' ? d.name.trim().toLowerCase() : '';
      if ((id && ids.has(id)) || (name && names.has(name))) existing++;
      else fresh++;
    }
    counts.newDesigns = fresh;
    counts.existingDesigns = existing;
  }
  return counts;
}

/** Plain lines that describe what a backup holds. */
export function describeBackupCounts(c: BackupCounts): string[] {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const lines = [
    plural(c.designs, 'design', 'designs'),
    plural(c.playlists, 'playlist', 'playlists'),
    plural(c.collections, 'collection', 'collections'),
    plural(c.alarms, 'alarm', 'alarms'),
    plural(c.displays, 'saved display', 'saved displays'),
  ];
  lines.push('Settings, shortcuts, collections and always-on care');
  lines.push('Timers: stopwatch, countdown and pomodoro');
  return lines;
}

/** Build one full backup file with a clear name, versions and a SHA-256 checksum. */
export function exportFullBackup(payload: BackupPayload, opts: { name?: string; now?: Date } = {}): string {
  const now = opts.now ?? new Date();
  const base = {
    app: 'fullscreen-clock' as const,
    format: SHARE_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind: 'backup' as const,
    name: opts.name?.trim() || backupName(now),
    appVersion: APP_VERSION,
    schemaVersion: STATE_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    state: payload,
  };
  const checksum = checksumForEnvelope(base as unknown as Record<string, unknown>);
  const envelope: FscBackupEnvelope = { ...base, checksum };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Inspect a full backup before anything changes. Returns counts, date, versions,
 * checksum status and plain warnings for corrupt or newer-schema files.
 * A file that cannot be restored has `canRestore: false` and no payload.
 */
export function inspectFullBackup(
  text: string,
  opts: { existingDesignIds?: Iterable<string>; existingDesignNames?: Iterable<string> } = {},
): BackupInspection {
  const size = typeof text === 'string' ? portableTextByteLength(text) : 0;
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, error: 'This backup file is empty.', size };
  }
  if (size > MAX_PORTABLE_FILE_BYTES) {
    return { ok: false, error: 'This file is larger than 72 MB, which is more than a backup file can be.', size };
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This backup file is damaged: it is not valid JSON.', size };
  }
  if (!isObj(value)) return { ok: false, error: 'This file is not a Fullscreen Clock backup.', size };
  const obj = value;
  if (obj.app !== undefined && obj.app !== 'fullscreen-clock') {
    return { ok: false, error: 'This JSON file is not a Fullscreen Clock backup.', size };
  }
  if (obj.kind !== 'backup') {
    const kind = typeof obj.kind === 'string' ? obj.kind : '';
    if (['design', 'designs', 'collection', 'playlist', 'bundle'].includes(kind)) {
      return { ok: false, error: 'This file is not a full backup. Use Import designs to add its designs, or export a new full backup from Settings.', size };
    }
    return { ok: false, error: 'This file is not a Fullscreen Clock backup.', size };
  }
  if (obj.format !== SHARE_FORMAT || typeof obj.formatVersion !== 'number' || !Number.isFinite(obj.formatVersion)) {
    return { ok: false, error: 'This backup file is damaged: its format is missing or not valid.', size };
  }
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    return { ok: false, error: 'This backup file is damaged: its name is missing.', size };
  }
  if (typeof obj.appVersion !== 'string' || !obj.appVersion.trim()) {
    return { ok: false, error: 'This backup file is damaged: its app version is missing.', size };
  }
  if (typeof obj.schemaVersion !== 'number' || !Number.isFinite(obj.schemaVersion) || obj.schemaVersion < 1) {
    return { ok: false, error: 'This backup file is damaged: its schema version is missing or not valid.', size };
  }
  if (!isObj(obj.state)) {
    return { ok: false, error: 'This backup file is damaged: it does not contain a saved setup.', size };
  }

  const formatVersion = obj.formatVersion;
  const schemaVersion = obj.schemaVersion;
  const newerFormat = formatVersion > BACKUP_FORMAT_VERSION;
  const newerSchema = schemaVersion > STATE_SCHEMA_VERSION;
  const warnings: string[] = [];
  if (newerFormat) {
    warnings.push(`This backup uses a newer backup format (version ${formatVersion}). This version of Fullscreen Clock supports version ${BACKUP_FORMAT_VERSION}. Update the app, then restore it again.`);
  }
  if (newerSchema) {
    warnings.push(`This backup was made by a newer version of Fullscreen Clock (schema version ${schemaVersion}). This app supports schema version ${STATE_SCHEMA_VERSION}. Update the app, then restore it again.`);
  }

  // Verify the checksum over every field except `checksum`.
  const withoutChecksum: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) if (key !== 'checksum') withoutChecksum[key] = obj[key];
  const checksumPresent = typeof obj.checksum === 'string' && /^sha256:[0-9a-f]{64}$/i.test(obj.checksum);
  const checksumValid = checksumPresent && checksumForEnvelope(withoutChecksum).toLowerCase() === String(obj.checksum).toLowerCase();
  if (!checksumPresent) {
    warnings.push('This backup file is damaged: its checksum is missing.');
  } else if (!checksumValid) {
    warnings.push('This backup file is damaged or was changed after it was made (checksum does not match).');
  }

  const state = obj.state;
  let shapeOk = true;
  if (!newerFormat && !newerSchema) {
    if (!Array.isArray(state.designs)) {
      return { ok: false, error: 'This backup file is damaged: its designs list is missing or not valid.', size };
    }
    if (!isObj(state.settings)) {
      return { ok: false, error: 'This backup file is damaged: its settings are missing or not valid.', size };
    }
    if (state.alarms !== undefined && !Array.isArray(state.alarms)) {
      return { ok: false, error: 'This backup file is damaged: its alarms list is not valid.', size };
    }
    if (state.collections !== undefined && !Array.isArray(state.collections)) {
      return { ok: false, error: 'This backup file is damaged: its collections list is not valid.', size };
    }
    if (state.playlists !== undefined && !Array.isArray(state.playlists)) {
      return { ok: false, error: 'This backup file is damaged: its playlists list is not valid.', size };
    }
  } else {
    shapeOk = Array.isArray(state.designs) || Array.isArray(state.collections) || isObj(state.settings);
  }

  const counts = countBackupPayload(state, {
    ids: opts.existingDesignIds ?? [],
    names: opts.existingDesignNames ?? [],
  });
  const summary = describeBackupCounts(counts);
  const canRestore = shapeOk && !newerFormat && !newerSchema && checksumPresent && checksumValid;
  if (!canRestore && warnings.length === 0) warnings.push('This backup file cannot be restored.');

  return {
    ok: true,
    name: obj.name.trim(),
    appVersion: obj.appVersion,
    schemaVersion,
    formatVersion,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
    size,
    checksum: typeof obj.checksum === 'string' ? obj.checksum : '',
    checksumPresent,
    checksumValid,
    newerSchema,
    canRestore,
    warnings,
    counts,
    summary,
    payload: canRestore ? (state as unknown as BackupPayload) : null,
  };
}
