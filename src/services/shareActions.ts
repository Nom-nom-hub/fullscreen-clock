import type { Design } from '../schema/types';
import { downloadText } from '../schema/io';
import { exportPortableShareDesign } from './portable';
import { isDesktop, writeExport } from './desktop';

export interface ClipboardLike {
  writeText: (text: string) => Promise<void>;
  readText: () => Promise<string>;
}

/** Save an `.fsc` share file to the desktop Exports folder, or download it in a browser. */
export async function saveShareFile(name: string, text: string): Promise<{ path: string | null; downloaded: boolean }> {
  if (isDesktop()) {
    const path = await writeExport(name, text);
    if (path) return { path, downloaded: false };
  }
  downloadText(name, text, 'application/x-fullscreen-clock-share');
  return { path: null, downloaded: true };
}

/** Clipboard calls can hang while a browser waits for a permission prompt; never leave the dialog stuck. */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(message));
    }, ms);
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function browserClipboard(): ClipboardLike | null {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return null;
  const c = navigator.clipboard;
  if (typeof c.writeText !== 'function' || typeof c.readText !== 'function') return null;
  return c as ClipboardLike;
}

/** Copy a design as `.fsc` text, ready to paste into a chat or an email. */
export async function copyDesignAsText(
  design: Design,
  deps: { clipboard?: ClipboardLike; collections?: Parameters<typeof exportPortableShareDesign>[1] } = {},
): Promise<{ name: string; assetCount: number; text: string }> {
  const exported = await exportPortableShareDesign(design, deps.collections);
  const clipboard = deps.clipboard ?? browserClipboard();
  if (!clipboard) throw new Error('Clipboard access is not available here. Use Export .fsc instead.');
  try {
    await withTimeout(clipboard.writeText(exported.text), 3000, 'Clipboard write timed out.');
  } catch {
    throw new Error('Clipboard access was blocked or did not respond. Use Export .fsc instead.');
  }
  return { name: exported.name, assetCount: exported.assetCount, text: exported.text };
}

/** Read text from the clipboard, with a plain error when the browser blocks it. */
export async function readClipboardText(deps: { clipboard?: ClipboardLike } = {}): Promise<string> {
  const clipboard = deps.clipboard ?? browserClipboard();
  if (!clipboard) throw new Error('Clipboard access is not available here. Paste the shared text into the box instead.');
  try {
    const text = await withTimeout(clipboard.readText(), 2500, 'Clipboard read timed out.');
    if (!text || !text.trim()) throw new Error('The clipboard is empty. Copy a shared design first, or paste its text into the box.');
    return text;
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('The clipboard is empty')) throw e;
    throw new Error('Clipboard access was blocked or did not respond. Paste the shared text into the box instead.');
  }
}

/** True for a file name with the `.fsc` extension. */
export function isFscFileName(name: string): boolean {
  return /\.fsc$/i.test(name.trim());
}
