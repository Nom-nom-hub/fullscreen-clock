import type { Alarm, Collection, Design, Settings } from '../schema/types';

export interface PersistedState {
  version: 1;
  designs: Design[]; // user + imported designs (built-ins come from code)
  settings: Settings;
  alarms: Alarm[];
  collections: Collection[];
  favorites: string[];
}

const KEY = 'fsc.state.v1';

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export interface StorageAdapter {
  load(): Promise<PersistedState | null>;
  save(state: PersistedState): Promise<void>;
  name: string;
}

/** Web adapter: localStorage. Desktop (Tauri) adapter below stores the same JSON in SQLite. */
export const webAdapter: StorageAdapter = {
  name: 'browser-local-storage',
  async load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      return JSON.parse(raw) as PersistedState;
    } catch {
      return null;
    }
  },
  async save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not persist state', e);
      throw e;
    }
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
  async save(state) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('save_state', { json: JSON.stringify(state) });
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
