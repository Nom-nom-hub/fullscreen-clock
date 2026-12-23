import { useEffect, useState } from 'react';
import type { Design } from '../schema/types';
import { PlaylistTimer, selectPlaylistDesign } from '../services/playlist';
import { appStore, useApp } from '../store/appStore';

export interface PlaylistDesignState {
  design: Design;
  playlistName: string | null;
  /** True while a playlist is active and has at least two usable designs. */
  fromPlaylist: boolean;
}

/**
 * Resolve the design a playlist shows now and advance the timer while a clock is visible.
 * The timer exists only while this hook is mounted, so no rotation work runs when no clock
 * is displayed. Rotation progress is saved so a restart resumes where it left off.
 */
export function usePlaylistDesign(
  playlistId: string | null | undefined,
  fallback: Design,
  enabled = true,
): PlaylistDesignState {
  const app = useApp();
  const [tick, setTick] = useState(0);
  const playlist = playlistId ? app.playlists.find((p) => p.id === playlistId) : undefined;

  const now = Date.now();
  const selection = playlist
    ? selectPlaylistDesign(playlist, now, (id) => !!app.designs.some((d) => d.id === id))
    : null;
  const selectedDesign = selection ? app.designs.find((d) => d.id === selection.designId) : undefined;
  const design = selectedDesign ?? fallback;

  // Persist the rotation slot (not the day shape, which follows the local clock).
  useEffect(() => {
    if (!enabled || !playlist || playlist.shape !== 'rotate' || playlist.designIds.length < 2 || !selection) return;
    appStore.setPlaylistProgress(playlist.id, selection.designId, selection.since);
  }, [enabled, playlist?.id, playlist?.shape, playlist?.designIds.length, selection?.designId, selection?.since]);

  // Advance at the next rotation or day-window boundary. Cleanup on close stops the timer.
  useEffect(() => {
    if (!enabled || !playlist || !selection || selection.nextChangeAt === null) return;
    const timer = new PlaylistTimer();
    const delay = selection.nextChangeAt - Date.now();
    timer.schedule(Math.max(20, delay), () => setTick((t) => (t + 1) % 1_000_000));
    return () => timer.stop();
  }, [enabled, playlist?.id, playlist?.shape, playlist?.rotateMinutes, playlist?.designIds.join('|'), playlist?.dayWindows.map((w) => `${w.designId}:${w.start}:${w.end}`).join('|'), selection?.designId, selection?.nextChangeAt, tick]);

  // After sleep or focus return, recompute the wall-clock slot at once instead of waiting for a stale timer.
  useEffect(() => {
    if (!enabled) return;
    const bump = () => setTick((t) => (t + 1) % 1_000_000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') bump();
    };
    window.addEventListener('fsc:resume', bump);
    window.addEventListener('focus', bump);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('fsc:resume', bump);
      window.removeEventListener('focus', bump);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);

  return {
    design,
    playlistName: playlist?.name ?? null,
    fromPlaylist: !!playlist && !!selection && playlist.designIds.length >= 2,
  };
}
