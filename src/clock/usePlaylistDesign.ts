import { useEffect, useState } from 'react';
import type { Design } from '../schema/types';
import { PlaylistTimer, selectPlaylistDesign, usablePlaylistDesignIds } from '../services/playlist';
import { appStore, useApp } from '../store/appStore';

export interface PlaylistDesignState {
  design: Design;
  playlistName: string | null;
  /** True while a playlist is active and has at least two usable designs. */
  fromPlaylist: boolean;
  /** Move to the next (+1) or previous (-1) design or playlist item. Returns false when nothing else is available. */
  step: (delta: 1 | -1) => boolean;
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
  // Manual next/previous step in Clock Mode. It clears at the next natural rotation or day boundary.
  const [stepOverride, setStepOverride] = useState<{ playlistId: string | null; designId: string; until: number | null } | null>(null);

  const now = Date.now();
  const exists = (id: string) => !!app.designs.some((d) => d.id === id);
  const selection = playlist ? selectPlaylistDesign(playlist, now, exists) : null;
  const selectedDesign = selection ? app.designs.find((d) => d.id === selection.designId) : undefined;
  const usableIds = playlist ? usablePlaylistDesignIds(playlist, exists) : [];
  const overrideDesign = stepOverride && stepOverride.playlistId === (playlist?.id ?? null)
    ? app.designs.find((d) => d.id === stepOverride.designId)
    : undefined;
  const design = overrideDesign ?? selectedDesign ?? fallback;

  // A new playlist or a newly requested design starts from its normal selection.
  useEffect(() => {
    setStepOverride(null);
  }, [playlist?.id, fallback.id]);

  // Clear a manual step at the next rotation or day-window boundary.
  useEffect(() => {
    if (!stepOverride || stepOverride.until === null) return;
    const delay = Math.max(20, stepOverride.until - Date.now());
    const timer = new PlaylistTimer();
    timer.schedule(delay, () => setStepOverride(null));
    return () => timer.stop();
  }, [stepOverride]);

  const step = (delta: 1 | -1): boolean => {
    if (playlist) {
      if (usableIds.length <= 1) return false;
      const current = design.id;
      const idx = Math.max(0, usableIds.indexOf(current));
      const next = usableIds[(idx + delta + usableIds.length) % usableIds.length];
      if (!next) return false;
      setStepOverride({ playlistId: playlist.id, designId: next, until: selection?.nextChangeAt ?? null });
      if (playlist.shape === 'rotate') appStore.setPlaylistProgress(playlist.id, next, Date.now());
      return true;
    }
    if (app.designs.length <= 1) return false;
    const idx = Math.max(0, app.designs.findIndex((d) => d.id === design.id));
    const next = app.designs[(idx + delta + app.designs.length) % app.designs.length];
    if (!next) return false;
    setStepOverride({ playlistId: null, designId: next.id, until: null });
    return true;
  };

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
    step,
  };
}
