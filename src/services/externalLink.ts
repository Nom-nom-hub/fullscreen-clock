/**
 * Open outbound links from the desktop app in the user's normal browser.
 * In a normal browser tab the link keeps its default behaviour.
 */
import { openUrl } from '@tauri-apps/plugin-opener';

export const HELP_REPO_URL = 'https://github.com/Nom-nom-hub/fullscreen-clock';
export const HELP_DOCS_BASE = `${HELP_REPO_URL}/blob/main/`;

/** True only in the Tauri v2 runtime. `withGlobalTauri` is off, so `__TAURI_INTERNALS__` is the marker. */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** The only outbound URLs the desktop app may hand to the OS: this repository on GitHub over https. */
export function isAllowedExternalLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
    if (parsed.origin !== 'https://github.com') return false;
    return parsed.pathname === '/Nom-nom-hub/fullscreen-clock' || parsed.pathname.startsWith('/Nom-nom-hub/fullscreen-clock/');
  } catch {
    return false;
  }
}

/**
 * In the desktop app, open an allowed link with the OS browser and cancel the WebView navigation.
 * In a normal browser, do nothing so the anchor still works as usual.
 */
export async function openExternalLink(url: string, event?: { preventDefault(): void }): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  if (!isAllowedExternalLink(url)) return false;
  event?.preventDefault();
  try {
    await openUrl(url);
    return true;
  } catch (e) {
    console.warn('Could not open external link', e);
    return false;
  }
}
