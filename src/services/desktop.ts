/**
 * Bridge to the Tauri Windows shell. In the browser every function degrades gracefully
 * so the whole app remains usable as a local-first web app.
 */
import { normalizeOpenDesignRequest, type PendingOpenDesign } from './pendingOpen';
import { normalizeFscOpenRequest, type PendingFscOpen } from './shareOpen';
import { displayFingerprint } from './monitors';

export interface MonitorInfo {
  id: number;
  name: string;
  width: number;
  height: number;
  scaleFactor: number;
  isPrimary: boolean;
  x: number;
  y: number;
  virtual?: boolean;
  /** True for the browser-style fallback used when the display API fails or is empty. Never persisted as a real display. */
  fallback?: boolean;
  /** Stable assignment identity (monitor name + resolution on desktop). */
  key?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  dataDir: string;
  dbPath: string;
}

export async function getAppInfo(): Promise<AppInfo | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<AppInfo>('get_info');
  } catch (e) {
    console.warn('get_info failed', e);
    return null;
  }
}

export function isDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: call } = await import('@tauri-apps/api/core');
  return call<T>(cmd, args);
}

/** Safe single-display fallback when the display API is missing, odd or throws. */
export function fallbackPrimaryMonitor(): MonitorInfo {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const sw = typeof window !== 'undefined' && window.screen?.width ? window.screen.width : 1920;
  const sh = typeof window !== 'undefined' && window.screen?.height ? window.screen.height : 1080;
  const base: MonitorInfo = {
    id: 0,
    name: 'Primary display',
    width: Math.max(1, Math.round(sw * dpr)),
    height: Math.max(1, Math.round(sh * dpr)),
    scaleFactor: dpr > 0 ? dpr : 1,
    isPrimary: true,
    x: 0,
    y: 0,
  };
  return { ...base, key: displayFingerprint(base), fallback: true };
}

/** Browser display list: one real display by default. `?previewDisplays=N` adds preview slots for trying multi-monitor UI. */
export function browserMonitors(search = '', screenW = 1920, screenH = 1080, dpr = 1): MonitorInfo[] {
  const params = new URLSearchParams(search);
  const requested = Number(params.get('previewDisplays') ?? '1');
  const count = Number.isFinite(requested) ? Math.min(4, Math.max(1, Math.floor(requested))) : 1;
  const w = Math.round(screenW * dpr);
  const h = Math.round(screenH * dpr);
  const main: MonitorInfo = { id: 0, name: 'This display', width: w, height: h, scaleFactor: dpr, isPrimary: true, x: 0, y: 0 };
  const list: MonitorInfo[] = [{ ...main, key: displayFingerprint(main) }];
  const previews: { name: string; width: number; height: number; x: number; y: number }[] = [
    { name: 'Studio Display 27 (preview)', width: 2560, height: 1440, x: -2560, y: 0 },
    { name: 'Portrait Display (preview)', width: 1080, height: 1920, x: w, y: 0 },
    { name: 'Projector (preview)', width: 1920, height: 1080, x: 0, y: h },
  ];
  for (let i = 1; i < count; i++) {
    const p = previews[i - 1];
    const m: MonitorInfo = { id: i, ...p, scaleFactor: 1, isPrimary: false, virtual: true };
    list.push({ ...m, key: displayFingerprint(m) });
  }
  return list;
}

export async function listMonitors(): Promise<MonitorInfo[]> {
  if (isDesktop()) {
    try {
      const rows = await invoke<MonitorInfo[]>('list_monitors');
      if (Array.isArray(rows) && rows.length > 0) {
        return rows.map((m) => (m && typeof m === 'object' ? { ...m, key: m.key || displayFingerprint(m) } : m)).filter((m) => m && typeof m === 'object');
      }
    } catch (e) {
      console.warn('list_monitors failed', e);
    }
    // Missing or odd display API: degrade to the primary display instead of failing.
    return [fallbackPrimaryMonitor()];
  }
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const sw = typeof window !== 'undefined' && window.screen?.width ? window.screen.width : 1920;
  const sh = typeof window !== 'undefined' && window.screen?.height ? window.screen.height : 1080;
  const search = typeof window !== 'undefined' ? window.location.search : '';
  return browserMonitors(search, sw, sh, dpr);
}

export interface ClockWindowInfo {
  label: string;
  designId: string | null;
  monitorId: number | null;
  /** Display identity recorded when the window opened; follows a moved/reordered display. */
  displayKey?: string | null;
  theme: 'auto' | 'dark' | 'light' | null;
  screensaver?: boolean;
  alwaysOnTop?: boolean;
}

export async function openClockWindow(
  designId: string | null,
  monitorId: number | null,
  displayKey?: string | null,
  theme?: 'auto' | 'dark' | 'light' | null,
  alwaysOnTop?: boolean,
  screensaver?: boolean,
): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    const label = await invoke<string>('open_clock', {
      designId,
      monitorId,
      displayKey: displayKey ?? null,
      theme: theme && theme !== 'auto' ? theme : null,
      alwaysOnTop: alwaysOnTop ?? false,
      screensaver: screensaver ?? false,
    });
    // Let the main window plan one more schedule pass now that this window exists to list.
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('fsc:clock-window-opened'));
    return label;
  } catch (e) {
    console.warn('open_clock failed', e);
    return null;
  }
}

export async function listClockWindows(): Promise<ClockWindowInfo[]> {
  return (await tryListClockWindows()) ?? [];
}

/** Like listClockWindows, but returns null when the shell lookup failed so callers do not treat open windows as closed. */
export async function tryListClockWindows(): Promise<ClockWindowInfo[] | null> {
  if (!isDesktop()) return [];
  try {
    return await invoke<ClockWindowInfo[]>('list_clock_windows');
  } catch (e) {
    console.warn('list_clock_windows failed', e);
    return null;
  }
}

export interface ClockWindowUpdate {
  label: string;
  designId: string;
  theme?: 'auto' | 'dark' | 'light' | null;
  /** Current design snapshot so a clock window with an older store shows the right revision. */
  design?: unknown;
}

/** Update open clock windows in place (day/night switch) without reopening or focusing them. */
export async function applyClockWindowUpdates(updates: ClockWindowUpdate[]): Promise<boolean> {
  if (!isDesktop() || updates.length === 0) return true;
  try {
    await invoke<number>('apply_clock_updates', {
      updates: updates.map((u) => ({
        label: u.label,
        designId: u.designId,
        theme: u.theme === 'light' || u.theme === 'dark' ? u.theme : null,
        design: u.design ?? null,
      })),
    });
    return true;
  } catch (e) {
    console.warn('apply_clock_updates failed', e);
    return false;
  }
}

export interface ClockWindowUpdateState {
  designId: string | null;
  theme: 'auto' | 'dark' | 'light' | null;
  design?: unknown;
}

/** Read the in-place update stored for this clock window in case the event arrived before the listener mounted. */
export async function getClockWindowUpdate(label: string): Promise<ClockWindowUpdateState | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<ClockWindowUpdateState | null>('get_clock_window_update', { label });
  } catch (e) {
    console.warn('get_clock_window_update failed', e);
    return null;
  }
}

/** Tell the main window that the user is active in this clock window. */
export async function relayUserActivity(): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('relay_user_activity');
  } catch {
    /* activity relay is best-effort */
  }
}

export async function focusClockWindow(label: string): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('focus_clock', { label });
  } catch (e) {
    console.warn('focus_clock failed', e);
  }
}

/** Re-check display geometry, fullscreen state and always-on-top on every clock window (after sleep/resume or a display change). */
export async function refreshClockWindows(): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('refresh_clock_windows');
  } catch (e) {
    console.warn('refresh_clock_windows failed', e);
  }
}

export interface DesktopBackupMeta {
  id: string;
  createdAt: string;
  reason: string;
  designs: number;
  size: number;
}

export async function createDesktopBackup(json: string, reason: string, keep: number, maxTotalBytes = 50 * 1024 * 1024): Promise<DesktopBackupMeta | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<DesktopBackupMeta>('create_backup', { json, reason, keep, maxTotalBytes });
  } catch (e) {
    console.warn('create_backup failed', e);
    return null;
  }
}

export async function listDesktopBackups(): Promise<DesktopBackupMeta[]> {
  if (!isDesktop()) return [];
  try {
    return await invoke<DesktopBackupMeta[]>('list_backups');
  } catch (e) {
    console.warn('list_backups failed', e);
    return [];
  }
}

/** Like listDesktopBackups, but throws so Settings can tell a failed read apart from no backups. */
export async function listDesktopBackupsStrict(): Promise<DesktopBackupMeta[]> {
  if (!isDesktop()) return [];
  return await invoke<DesktopBackupMeta[]>('list_backups');
}

export async function readDesktopBackup(id: string): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<string>('read_backup', { id });
  } catch (e) {
    console.warn('read_backup failed', e);
    return null;
  }
}

export async function deleteDesktopBackup(id: string): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('delete_backup', { id });
  } catch (e) {
    console.warn('delete_backup failed', e);
  }
}

/** Like deleteDesktopBackup, but throws so Settings can tell the user the backup is still there. */
export async function deleteDesktopBackupStrict(id: string): Promise<void> {
  if (!isDesktop()) return;
  await invoke('delete_backup', { id });
}

export async function closeClockWindow(label?: string | null): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('close_clock', { label: label ?? null });
  } catch (e) {
    console.warn('close_clock failed', e);
  }
}

export async function setAlwaysOnTop(label: string, onTop: boolean): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('set_always_on_top', { label, onTop });
  } catch (e) {
    console.warn(e);
  }
}

export async function setFullscreenDesktop(label: string, fullscreen: boolean, monitorId?: number | null): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('set_fullscreen', { label, fullscreen, monitorId: monitorId ?? null });
  } catch (e) {
    console.warn(e);
  }
}

export async function setStartup(enabled: boolean): Promise<boolean> {
  if (!isDesktop()) return false;
  try {
    await invoke('set_startup', { enabled });
    return true;
  } catch (e) {
    console.warn('set_startup failed', e);
    return false;
  }
}

function toTauriAccel(accel: string): string {
  return accel.replace(/\bMod\b/g, 'CommandOrControl');
}

export async function registerGlobalShortcuts(openClock: string, showApp: string, screensaver: string): Promise<boolean> {
  if (!isDesktop()) return false;
  try {
    await invoke('register_global_shortcuts', {
      openClock: toTauriAccel(openClock),
      showApp: toTauriAccel(showApp),
      screensaver: toTauriAccel(screensaver),
    });
    return true;
  } catch (e) {
    console.warn('register_global_shortcuts failed', e);
    return false;
  }
}

export interface SavedAssetInfo {
  id: string;
  name: string;
  kind: string;
  fileName: string;
  filePath: string;
}

/** Save a local image, video or font in the app data folder. Returns its asset id and file path. */
export async function saveVideoAsset(name: string, dataBase64: string): Promise<SavedAssetInfo> {
  if (!isDesktop()) throw new Error('The Windows app stores video files in its data folder.');
  return await invoke<SavedAssetInfo>('save_asset', { name, dataBase64 });
}

export interface StoredAssetInfo {
  id: string;
  name: string;
  kind: string;
  filePath: string;
  createdAt: string;
}

export async function listVideoAssets(): Promise<StoredAssetInfo[]> {
  return (await listVideoAssetsStrict()) ?? [];
}

/** Returns null when the lookup failed, so hydration can retry instead of marking files missing. */
export async function listVideoAssetsStrict(): Promise<StoredAssetInfo[] | null> {
  if (!isDesktop()) return [];
  try {
    const rows = await invoke<StoredAssetInfo[]>('list_assets');
    if (!Array.isArray(rows)) return [];
    return rows.filter((a) => a && a.kind === 'video');
  } catch (e) {
    console.warn('list_assets failed', e);
    return null;
  }
}

/** Remove a saved local asset from the app data folder (desktop) or IndexedDB (browser). */
export async function deleteVideoAsset(id: string): Promise<void> {
  if (!isDesktop()) return;
  await invoke('delete_asset', { id });
}

export async function writeExport(filename: string, contents: string): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<string>('write_export', { filename, contents });
  } catch (e) {
    console.warn('write_export failed', e);
    return null;
  }
}

export interface FscFileContent {
  name: string;
  path: string;
  text: string;
  size: number;
}

/** Read a `.fsc` file passed by Windows at launch or from a second instance. Never runs its contents. */
export async function readFscFile(path: string): Promise<{ ok: true; file: FscFileContent } | { ok: false; error: string }> {
  if (!isDesktop()) return { ok: false, error: 'Opening .fsc files from Windows needs the desktop app.' };
  try {
    const file = await invoke<FscFileContent>('read_fsc_file', { path });
    if (!file || typeof file.text !== 'string') return { ok: false, error: 'The .fsc file could not be read.' };
    return { ok: true, file };
  } catch (e) {
    const message = typeof e === 'string' ? e : e instanceof Error ? e.message : '';
    return { ok: false, error: message || 'The .fsc file could not be read.' };
  }
}

/** Reads and clears a `.fsc` path stored by the shell while the main window was loading. */
export async function takePendingFscFile(): Promise<PendingFscOpen | null> {
  if (!isDesktop()) return null;
  try {
    const raw = await invoke<unknown>('take_pending_fsc_file');
    return normalizeFscOpenRequest(raw);
  } catch (e) {
    console.warn('take_pending_fsc_file failed', e);
    return null;
  }
}

/** Clears the stored `.fsc` path after the live event delivered it. */
export async function clearPendingFscFile(seq?: number): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('clear_pending_fsc_file', { seq: seq ?? null });
  } catch (e) {
    console.warn('clear_pending_fsc_file failed', e);
  }
}

export interface MarketplacePackageWrite {
  folderName: string;
  packageFileName: string;
  packageJson: string;
  previewBase64: string;
}

/** Write Documents/FullscreenClock/Marketplace/<id>/designs/<id>.json plus preview.png. */
export async function writeMarketplacePackage(input: MarketplacePackageWrite): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<string>('write_marketplace_package', {
      folderName: input.folderName,
      packageFileName: input.packageFileName,
      packageJson: input.packageJson,
      previewBase64: input.previewBase64,
    });
  } catch (e) {
    console.warn('write_marketplace_package failed', e);
    throw e instanceof Error ? e : new Error(typeof e === 'string' ? e : 'The marketplace package could not be written.');
  }
}

export async function backupDatabase(): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    return await invoke<string>('backup_database', { path: null });
  } catch (e) {
    console.warn('backup_database failed', e);
    return null;
  }
}

export async function showMainWindow(): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('show_main');
  } catch {
    /* ignore */
  }
}

/** Ask the main window to open a design in Design Studio (used from a clock window). */
export async function openInStudio(designId: string): Promise<boolean> {
  if (!isDesktop()) return false;
  try {
    await invoke('open_in_studio', { designId });
    return true;
  } catch (e) {
    console.warn('open_in_studio failed', e);
    return false;
  }
}

/** Reads and clears a design request stored by the shell while the main window was loading. */
export async function takePendingOpenDesign(): Promise<PendingOpenDesign | null> {
  if (!isDesktop()) return null;
  try {
    const raw = await invoke<unknown>('take_pending_open_design');
    return normalizeOpenDesignRequest(raw);
  } catch (e) {
    console.warn('take_pending_open_design failed', e);
    return null;
  }
}

/** Clears the stored design request after the main window received the live event. */
export async function clearPendingOpenDesign(seq?: number): Promise<void> {
  if (!isDesktop()) return;
  try {
    await invoke('clear_pending_open_design', { seq: seq ?? null });
  } catch (e) {
    console.warn('clear_pending_open_design failed', e);
  }
}

export async function onDesktopEvent<T>(event: string, handler: (payload: T) => void): Promise<() => void> {
  if (!isDesktop()) return () => undefined;
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const un = await listen<T>(event, (e) => handler(e.payload));
    return un;
  } catch {
    return () => undefined;
  }
}

/** Normalize an accelerator from the shortcut editor ("Mod+S") to a DOM KeyboardEvent check. */
export function matchesAccel(e: KeyboardEvent, accel: string): boolean {
  const parts = accel.split('+').map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (!parts.length) return false;
  const key = parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1));
  const wantMod = mods.has('mod') || mods.has('ctrl') || mods.has('cmd') || mods.has('meta');
  const wantShift = mods.has('shift');
  const wantAlt = mods.has('alt');
  const hasMod = e.ctrlKey || e.metaKey;
  if (wantMod !== hasMod) return false;
  if (wantShift !== e.shiftKey) return false;
  if (wantAlt !== e.altKey) return false;
  const k = e.key.toLowerCase();
  if (key === 'delete') return k === 'delete';
  if (key === 'space') return k === ' ' || k === 'spacebar';
  if (key === 'enter') return k === 'enter';
  if (key === 'escape') return k === 'escape';
  return k === key;
}
