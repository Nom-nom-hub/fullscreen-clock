import type { Alarm, BackupMeta, BackupReason, Collection, Design, DesignPlaylist, DesignVersion, MarketplaceData, ReusableComponent, Settings, TimerSnapshot } from '../schema/types';
import { DEFAULT_MAX_BACKUP_TOTAL_BYTES, backupId, pruneBackups } from '../services/backups';

export interface PersistedState {
  version: 1;
  /** App-state schema. Version 2 adds design playlists. Older saves omit it. */
  schemaVersion?: number;
  designs: Design[]; // user + imported designs (built-ins come from code)
  settings: Settings;
  alarms: Alarm[];
  collections: Collection[];
  favorites: string[];
  /** Design version history (optional so old payloads still load). */
  history?: DesignVersion[];
  /** Timestamp (ms) of the newest backup, used to space automatic backups. */
  lastBackupAt?: number | null;
  /** User and plugin reusable components. */
  components?: ReusableComponent[];
  /** Marketplace sources, installed items, plugin shaders and cached catalogs. */
  marketplace?: MarketplaceData;
  /** Revision of the saved snapshot this state was loaded from (SQLite optimistic lock). */
  revision?: number;
  /** One-time state migrations that have already run. */
  migrations?: string[];
  /** Design playlists (optional so saves from 1.7.2 and older still load). */
  playlists?: DesignPlaylist[];
  /** Stopwatch, countdown and pomodoro snapshot (optional so older saves still load). */
  timers?: TimerSnapshot;
}

export interface SaveResult {
  saved: boolean;
  revision: number;
}

const KEY = 'fsc.state.v1';
const BACKUP_KEY = 'fsc.backups.v1';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export interface SaveOptions {
  /** Bypass the revision check when replacing unreadable data with a recovered backup. */
  force?: boolean;
}

export interface StorageAdapter {
  load(): Promise<PersistedState | null>;
  save(state: PersistedState, opts?: SaveOptions): Promise<SaveResult | void>;
  name: string;
  listBackups(): Promise<BackupMeta[]>;
  createBackup(state: PersistedState, reason: BackupReason, keep: number, maxTotalBytes?: number): Promise<BackupMeta | null>;
  readBackup(id: string): Promise<PersistedState | null>;
  deleteBackup(id: string): Promise<void>;
}

interface BackupRecord {
  meta: BackupMeta;
  state: PersistedState;
}

interface BackupFile {
  version: 1;
  items: BackupRecord[];
}

function readBackupFile(): BackupFile {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return { version: 1, items: [] };
    const parsed = JSON.parse(raw) as Partial<BackupFile>;
    const items = Array.isArray(parsed.items)
      ? parsed.items.filter((it): it is BackupRecord => !!it && typeof it === 'object' && !!it.meta && typeof it.meta.id === 'string' && !!it.state && typeof it.state === 'object')
      : [];
    return { version: 1, items };
  } catch {
    return { version: 1, items: [] };
  }
}

function writeBackupFile(file: BackupFile) {
  localStorage.setItem(BACKUP_KEY, JSON.stringify(file));
}

/** Web adapter: localStorage. Desktop (Tauri) adapter below stores the same JSON in SQLite. */
export const webAdapter: StorageAdapter = {
  name: 'browser-local-storage',
  async load() {
    // Corrupt JSON is thrown so the app store can try the newest backup.
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedState;
  },
  async save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not persist state', e);
      throw e;
    }
  },
  async listBackups() {
    return readBackupFile().items.map((it) => it.meta);
  },
  async createBackup(state, reason, keep, maxTotalBytes) {
    const json = JSON.stringify(state);
    let size = json.length;
    try {
      if (typeof Blob !== 'undefined') size = new Blob([json]).size;
    } catch {
      /* keep the character count */
    }
    const file = readBackupFile();
    // Two backups in the same millisecond must not overwrite each other: bump the timestamp until the id is free.
    let now = Date.now();
    let id = backupId(now, reason);
    while (file.items.some((it) => it.meta.id === id)) {
      now += 1;
      id = backupId(now, reason);
    }
    const meta: BackupMeta = {
      id,
      createdAt: new Date(now).toISOString(),
      reason,
      designs: Array.isArray(state.designs) ? state.designs.length : 0,
      size,
    };
    let items = pruneBackups([{ meta, state }, ...file.items], keep, maxTotalBytes ?? DEFAULT_MAX_BACKUP_TOTAL_BYTES);
    // On a full storage quota, drop the oldest backups until the write fits.
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        writeBackupFile({ version: 1, items });
        return meta;
      } catch (e) {
        console.warn('Backup write failed', e);
        if (items.length <= 1) break;
        items = items.slice(0, items.length - 1);
      }
    }
    return null;
  },
  async readBackup(id) {
    const hit = readBackupFile().items.find((it) => it.meta.id === id);
    return hit ? hit.state : null;
  },
  async deleteBackup(id) {
    const file = readBackupFile();
    const items = file.items.filter((it) => it.meta.id !== id);
    // Let a storage failure reach the caller so Settings can say the backup is still there.
    writeBackupFile({ version: 1, items });
  },
};

export const desktopAdapter: StorageAdapter = {
  name: 'sqlite',
  async load() {
    const { invoke } = await import('@tauri-apps/api/core');
    const raw = await invoke<string | null>('load_state');
    if (!raw) return null;
    return JSON.parse(raw) as PersistedState;
  },
  async save(state, opts) {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<SaveResult>('save_state', { json: JSON.stringify(state), force: opts?.force ?? false });
  },
  async listBackups() {
    const d = await import('../services/desktop');
    const metas = await d.listDesktopBackupsStrict();
    return metas.map((m) => ({
      id: m.id,
      createdAt: m.createdAt,
      reason: (['auto', 'manual', 'pre-restore', 'pre-import'] as BackupReason[]).includes(m.reason as BackupReason) ? (m.reason as BackupReason) : 'auto',
      designs: m.designs,
      size: m.size,
    }));
  },
  async createBackup(state, reason, keep, maxTotalBytes) {
    const d = await import('../services/desktop');
    const meta = await d.createDesktopBackup(JSON.stringify(state), reason, keep, maxTotalBytes ?? DEFAULT_MAX_BACKUP_TOTAL_BYTES);
    if (!meta) return null;
    return { id: meta.id, createdAt: meta.createdAt, reason, designs: meta.designs, size: meta.size };
  },
  async readBackup(id) {
    const d = await import('../services/desktop');
    const raw = await d.readDesktopBackup(id);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedState;
  },
  async deleteBackup(id) {
    const d = await import('../services/desktop');
    await d.deleteDesktopBackupStrict(id);
  },
};

export function activeAdapter(): StorageAdapter {
  return isTauri() ? desktopAdapter : webAdapter;
}

/* ---------- Imported fonts (persist across restarts; registered through FontFace API) ---------- */

export interface StoredFont {
  name: string;
  dataUrl: string;
  family: string;
  addedAt: number;
}

const FONT_KEY = 'fsc.fonts.v1';

export function listStoredFonts(): StoredFont[] {
  try {
    const raw = localStorage.getItem(FONT_KEY);
    const list = raw ? (JSON.parse(raw) as StoredFont[]) : [];
    return Array.isArray(list) ? list.filter((f) => typeof f.name === 'string' && typeof f.dataUrl === 'string') : [];
  } catch {
    return [];
  }
}

export async function registerStoredFonts(): Promise<string[]> {
  const loaded: string[] = [];
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return loaded;
  for (const f of listStoredFonts()) {
    try {
      const face = new FontFace(f.family, `url(${f.dataUrl})`);
      await face.load();
      (document.fonts as unknown as { add: (f: FontFace) => void }).add(face);
      loaded.push(f.name);
    } catch (e) {
      console.warn('Font failed to load', f.name, e);
    }
  }
  return loaded;
}

export async function importFontFile(file: File): Promise<StoredFont> {
  const allowed = /\.(ttf|otf|woff2?)$/i.test(file.name);
  if (!allowed) throw new Error('Unsupported font file. Use TTF, OTF, WOFF or WOFF2.');
  if (file.size > 2_500_000) throw new Error('Font file is too large (max 2.5 MB).');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read font file.'));
    reader.readAsDataURL(file);
  });
  const base = file.name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9 _-]/g, '').trim() || 'Custom Font';
  const family = `${base} (Imported)`;
  const name = base.slice(0, 40);
  const face = new FontFace(family, `url(${dataUrl})`);
  await face.load();
  (document.fonts as unknown as { add: (f: FontFace) => void }).add(face);
  const stored: StoredFont = { name, dataUrl, family, addedAt: Date.now() };
  const list = listStoredFonts().filter((f) => f.name !== name);
  list.push(stored);
  try {
    localStorage.setItem(FONT_KEY, JSON.stringify(list.slice(-12)));
  } catch {
    throw new Error('Could not save the font. Local storage is full.');
  }
  return stored;
}

/* ---------- Imported images: downscale and embed as data URL (no large binaries in SQLite) ---------- */

export async function importImageFile(file: File, maxDim = 2560): Promise<string> {
  if (!/^image\/(png|jpe?g|webp|gif|avif)$/i.test(file.type)) throw new Error('Use a PNG, JPG, WebP, GIF or AVIF image.');
  if (file.size > 25_000_000) throw new Error('Image is too large (max 25 MB).');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read image.'));
    reader.readAsDataURL(file);
  });
  if (file.type === 'image/gif' && file.size < 1_500_000) return dataUrl;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('Image could not be decoded.'));
      im.src = dataUrl;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', 0.86);
    return out.length < dataUrl.length ? out : dataUrl;
  } catch {
    return dataUrl;
  }
}
