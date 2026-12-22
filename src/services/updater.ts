/**
 * In-app updates for the Windows app.
 *
 * The desktop shell uses the Tauri updater plugin. It asks GitHub Releases
 * (releases/latest/download/latest.json) for the newest signed release, downloads it,
 * verifies the signature and installs it. Then the app offers a restart.
 *
 * In the browser this degrades to "unsupported": the web build always runs the latest code.
 */
import { useSyncExternalStore } from 'react';
import { isDesktop } from './desktop';

export type UpdateStage = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error' | 'unsupported';

export interface UpdateState {
  stage: UpdateStage;
  version?: string;
  notes?: string;
  /** 0..1 while downloading, when the server reports a size. */
  progress?: number;
  error?: string;
}

type Listener = (s: UpdateState) => void;

interface PendingUpdate {
  version: string;
  downloadAndInstall: (onEvent: (event: { event: string; data?: { contentLength?: number; chunkLength?: number } }) => void) => Promise<void>;
}

let state: UpdateState = { stage: 'idle' };
const listeners = new Set<Listener>();
let pending: PendingUpdate | null = null;

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  listeners.forEach((cb) => cb(state));
}

export function getUpdateState(): UpdateState {
  return state;
}

export function subscribeUpdate(cb: Listener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(subscribeUpdate, getUpdateState, getUpdateState);
}

/** Ask GitHub Releases for a newer version. Safe to call in the browser (returns "unsupported"). */
export async function checkForUpdate(): Promise<UpdateState> {
  if (!isDesktop()) {
    set({ stage: 'unsupported' });
    return state;
  }
  if (state.stage === 'downloading') return state;
  set({ stage: 'checking', error: undefined });
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (update) {
      pending = {
        version: update.version,
        downloadAndInstall: (onEvent) => update.downloadAndInstall(onEvent as never),
      };
      set({ stage: 'available', version: update.version, notes: update.body ?? '', progress: 0 });
    } else {
      pending = null;
      set({ stage: 'current', version: undefined, notes: undefined, progress: undefined });
    }
  } catch (e) {
    set({ stage: 'error', error: e instanceof Error ? e.message : String(e) });
  }
  return state;
}

/** Download the found update, verify it and install it. The app restarts afterwards on request. */
export async function installUpdate(): Promise<UpdateState> {
  if (!pending) return state;
  const version = pending.version;
  set({ stage: 'downloading', progress: 0, error: undefined, version });
  try {
    let total = 0;
    let got = 0;
    await pending.downloadAndInstall((event) => {
      if (event.event === 'Started') {
        total = event.data?.contentLength ?? 0;
        got = 0;
        set({ progress: total > 0 ? 0 : undefined });
      } else if (event.event === 'Progress') {
        got += event.data?.chunkLength ?? 0;
        if (total > 0) set({ progress: Math.max(0, Math.min(1, got / total)) });
      } else if (event.event === 'Finished') {
        set({ progress: 1 });
      }
    });
    set({ stage: 'ready', progress: 1, version });
  } catch (e) {
    set({ stage: 'error', error: e instanceof Error ? e.message : String(e) });
  }
  return state;
}

/** Restart the app so the installed update starts. */
export async function restartApp(): Promise<void> {
  if (!isDesktop()) return;
  try {
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (e) {
    set({ stage: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}
