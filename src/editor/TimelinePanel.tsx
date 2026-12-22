import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, IconButton, NumberInput, Select } from '../components/ui';
import { newId } from '../schema/defaults';
import type { Timeline, TimelineEasing, TimelineKeyframe, TimelineProperty, TimelineTrack } from '../schema/types';
import { editorStore, useEditor } from '../store/editorStore';

/* ---------- Timeline preview time shared with the canvas ---------- */

let previewMs: number | null = null;
const previewListeners = new Set<() => void>();

/** Set the static timeline time shown on the canvas, or null to turn timeline sampling off. */
export function setTimelinePreview(ms: number | null): void {
  if (previewMs === ms) return;
  previewMs = ms;
  previewListeners.forEach((cb) => cb());
}

export function useTimelinePreview(): number | null {
  return useSyncExternalStore(
    (cb) => {
      previewListeners.add(cb);
      return () => previewListeners.delete(cb);
    },
    () => previewMs,
    () => previewMs,
  );
}

/* ---------- Property helpers ---------- */

const DEFAULT_DURATION = 8000;

const PROPERTY_LABEL: Record<TimelineProperty, string> = { x: 'X offset', y: 'Y offset', scale: 'Scale', rotation: 'Rotation', opacity: 'Opacity' };
const PROPERTY_SHORT: Record<TimelineProperty, string> = { x: 'X', y: 'Y', scale: 'Scale', rotation: 'Rotate', opacity: 'Opacity' };
const PROPERTY_UNIT: Record<TimelineProperty, string> = { x: 'px', y: 'px', scale: '×', rotation: '°', opacity: '' };
const PROPERTY_MIN: Record<TimelineProperty, number> = { x: -10000, y: -10000, scale: 0, rotation: -3600, opacity: 0 };
const PROPERTY_MAX: Record<TimelineProperty, number> = { x: 10000, y: 10000, scale: 10, rotation: 3600, opacity: 1 };
const PROPERTY_STEP: Record<TimelineProperty, number> = { x: 1, y: 1, scale: 0.05, rotation: 1, opacity: 0.05 };
const PROPERTIES: TimelineProperty[] = ['x', 'y', 'scale', 'rotation', 'opacity'];
const EASINGS: { value: TimelineEasing; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'ease', label: 'Ease' },
  { value: 'ease-in', label: 'Ease in' },
  { value: 'ease-out', label: 'Ease out' },
  { value: 'ease-in-out', label: 'Ease in-out' },
];

function defaultKeyframeValue(property: TimelineProperty, opacity: number): number {
  if (property === 'scale') return 1;
  if (property === 'opacity') return Math.max(0, Math.min(1, opacity));
  return 0;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

function sortKeyframes(list: TimelineKeyframe[]): TimelineKeyframe[] {
  return [...list].sort((a, b) => a.t - b.t);
}

export function TimelinePanel() {
  const state = useEditor();
  const design = state.design;
  const timeline = design?.timeline;
  const duration = timeline?.duration ?? DEFAULT_DURATION;
  const tracks = useMemo(() => timeline?.tracks ?? [], [timeline]);
  const loop = timeline?.loop ?? true;

  const [open, setOpen] = useState(true);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);
  const [addProp, setAddProp] = useState<TimelineProperty>('opacity');
  const playheadRef = useRef(0);
  playheadRef.current = playhead;

  const selectedEl = state.selectedIds.length ? design?.elements.find((e) => e.id === state.selectedIds[0]) : undefined;

  // Stop playback when the panel closes or the design closes.
  useEffect(() => {
    if (!open || !design) setPlaying(false);
  }, [open, design]);

  // Keep the shared preview time in sync.
  useEffect(() => {
    if (playing && open && design?.timeline) setTimelinePreview(playhead);
    else setTimelinePreview(null);
  }, [playing, open, playhead, design?.timeline]);

  // Clean up on unmount.
  useEffect(() => () => setTimelinePreview(null), []);

  // Playback loop: advances the playhead at frame rate while playing.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      acc += dt;
      if (acc >= 33) {
        const total = timeline?.duration ?? DEFAULT_DURATION;
        let next = playheadRef.current + acc;
        acc = 0;
        if (next >= total) {
          if (loop) next = next % total;
          else {
            next = total;
            setPlayhead(total);
            setPlaying(false);
            return;
          }
        }
        setPlayhead(next);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, loop, timeline?.duration]);

  // Clamp the playhead when the duration shrinks.
  useEffect(() => {
    if (playhead > duration) setPlayhead(duration);
  }, [duration, playhead]);

  if (!design) return null;

  const mutateTimeline = (fn: (tl: Timeline) => Timeline, coalesceKey?: string) => {
    editorStore.update((d) => ({ ...d, timeline: fn(d.timeline ?? { duration: DEFAULT_DURATION, loop: true, tracks: [] }) }), { coalesceKey });
  };

  const setDurationSec = (seconds: number) => {
    const ms = Math.round(clamp(seconds, 0.2, 600) * 1000);
    setPlayhead((p) => Math.min(p, ms));
    mutateTimeline(
      (tl) => ({
        ...tl,
        duration: ms,
        tracks: tl.tracks.map((tr) => ({ ...tr, keyframes: sortKeyframes(tr.keyframes.map((k) => ({ ...k, t: Math.min(k.t, ms) }))) })),
      }),
      'timeline-duration',
    );
  };

  const setLoop = (value: boolean) => mutateTimeline((tl) => ({ ...tl, loop: value }), 'timeline-loop');

  const togglePlay = () => {
    if (!playing) {
      if (!timeline?.tracks.length) return;
      if (playheadRef.current >= duration - 1) setPlayhead(0);
      setPlaying(true);
    } else setPlaying(false);
  };

  const scrubTo = (ms: number) => {
    setPlaying(false);
    setPlayhead(clamp(ms, 0, duration));
  };

  const addTrack = () => {
    if (!selectedEl) return;
    if (tracks.some((t) => t.elementId === selectedEl.id && t.property === addProp)) return;
    const value = defaultKeyframeValue(addProp, selectedEl.opacity);
    const track: TimelineTrack = {
      id: newId('trk'),
      elementId: selectedEl.id,
      property: addProp,
      keyframes: [
        { id: newId('kf'), t: 0, value, easing: 'ease-in-out' },
        { id: newId('kf'), t: duration, value, easing: 'ease-in-out' },
      ],
    };
    mutateTimeline((tl) => ({ ...tl, duration: tl.duration ?? DEFAULT_DURATION, tracks: [...tl.tracks, track] }), `tl-add:${track.id}`);
    setSelectedTrackId(track.id);
    setSelectedKfId(null);
  };

  const deleteTrack = (trackId: string) => {
    mutateTimeline((tl) => ({ ...tl, tracks: tl.tracks.filter((t) => t.id !== trackId) }), `tl-deltrack:${trackId}`);
    if (selectedTrackId === trackId) {
      setSelectedTrackId(null);
      setSelectedKfId(null);
    }
  };

  const addKeyframe = (track: TimelineTrack) => {
    const el = design.elements.find((e) => e.id === track.elementId);
    const value = defaultKeyframeValue(track.property, el?.opacity ?? 1);
    const t = Math.round(clamp(playheadRef.current, 0, duration));
    const existing = track.keyframes.find((k) => Math.abs(k.t - t) <= 20);
    let newKfId = existing?.id ?? newId('kf');
    mutateTimeline(
      (tl) => ({
        ...tl,
        tracks: tl.tracks.map((tr) => {
          if (tr.id !== track.id) return tr;
          const next = existing
            ? tr.keyframes.map((k) => (k.id === existing.id ? { ...k, t, value } : k))
            : [...tr.keyframes, { id: newKfId, t, value, easing: 'ease-in-out' as TimelineEasing }];
          return { ...tr, keyframes: sortKeyframes(next) };
        }),
      }),
      `tl-addkf:${track.id}:${t}`,
    );
    setSelectedTrackId(track.id);
    setSelectedKfId(newKfId);
  };

  const updateKeyframe = (trackId: string, kfId: string, patch: Partial<TimelineKeyframe>, coalesceKey: string) => {
    mutateTimeline(
      (tl) => ({
        ...tl,
        tracks: tl.tracks.map((tr) =>
          tr.id !== trackId
            ? tr
            : {
                ...tr,
                keyframes: sortKeyframes(tr.keyframes.map((k) => (k.id === kfId ? { ...k, ...patch, t: clamp(patch.t ?? k.t, 0, tl.duration) } : k))),
              },
        ),
      }),
      coalesceKey,
    );
  };

  const deleteKeyframe = (trackId: string, kfId: string) => {
    mutateTimeline(
      (tl) => ({ ...tl, tracks: tl.tracks.map((tr) => (tr.id === trackId ? { ...tr, keyframes: tr.keyframes.filter((k) => k.id !== kfId) } : tr)) }),
      `tl-delkf:${kfId}`,
    );
    if (selectedKfId === kfId) setSelectedKfId(null);
  };

  const selectedTrack = tracks.find((t) => t.id === selectedTrackId) ?? null;
  const selectedKf = selectedTrack?.keyframes.find((k) => k.id === selectedKfId) ?? null;
  const duplicateTrack = selectedEl ? tracks.some((t) => t.elementId === selectedEl.id && t.property === addProp) : false;
  const elementName = (id: string) => {
    const el = design.elements.find((e) => e.id === id);
    return el ? el.name || ELEMENT_NAME_FALLBACK(el.type) : 'Missing element';
  };

  return (
    <section className={`timeline-panel ${open ? '' : 'is-collapsed'}`} aria-label="Timeline animation editor">
      <div className="timeline-head">
        <button
          type="button"
          className="timeline-toggle"
          aria-expanded={open}
          aria-label={open ? 'Collapse timeline' : 'Expand timeline'}
          onClick={() => setOpen((o) => !o)}
        >
          <span className={`timeline-chevron ${open ? 'is-open' : ''}`} aria-hidden="true">›</span>
        </button>
        <span className="timeline-title">Timeline</span>
        <span className="timeline-count">{tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}</span>
        <Button
          size="sm"
          variant={playing ? 'accentSoft' : 'default'}
          icon={playing ? 'pause' : 'play'}
          onClick={togglePlay}
          disabled={tracks.length === 0}
          title={playing ? 'Pause timeline preview' : 'Preview timeline on the canvas'}
          aria-label={playing ? 'Pause timeline preview' : 'Preview timeline on the canvas'}
        >
          {playing ? 'Pause' : 'Preview'}
        </Button>
        <label className="timeline-field">
          <span>Duration</span>
          <NumberInput
            value={round2(duration / 1000)}
            onChange={setDurationSec}
            min={0.2}
            max={600}
            step={0.1}
            suffix="s"
            ariaLabel="Timeline duration in seconds"
          />
        </label>
        <label className="timeline-field timeline-loop">
          <input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} aria-label="Loop timeline" />
          <span>Loop</span>
        </label>
        <span className="timeline-time" aria-live="off">
          {(playhead / 1000).toFixed(2)}s / {(duration / 1000).toFixed(2)}s
        </span>
      </div>

      {open ? (
        <div className="timeline-body">
          <div className="timeline-scrub-row">
            <input
              type="range"
              className="timeline-scrub"
              min={0}
              max={duration}
              step={10}
              value={Math.round(playhead)}
              onChange={(e) => scrubTo(Number(e.target.value))}
              aria-label="Timeline playhead"
            />
          </div>

          <div className="timeline-add-row">
            {selectedEl ? (
              <>
                <span className="timeline-selected" title={selectedEl.name}>
                  Selected: <strong>{selectedEl.name || ELEMENT_NAME_FALLBACK(selectedEl.type)}</strong>
                </span>
                <Select
                  value={addProp}
                  onChange={(v) => setAddProp(v as TimelineProperty)}
                  options={PROPERTIES.map((p) => ({ value: p, label: PROPERTY_LABEL[p] }))}
                  ariaLabel="Track property"
                />
                <Button
                  size="sm"
                  variant="default"
                  icon="plus"
                  onClick={addTrack}
                  disabled={duplicateTrack}
                  title={duplicateTrack ? 'A track for this property already exists' : 'Animate the selected element property over time'}
                >
                  Add track
                </Button>
              </>
            ) : (
              <span className="timeline-hint-inline">Select an element on the canvas to add a track.</span>
            )}
          </div>

          {tracks.length === 0 ? (
            <div className="timeline-empty">
              Select an element, then add a track to animate it over time. X and Y are offsets from the element position, scale is a multiplier, rotation is an offset in degrees and opacity is the value at that keyframe.
            </div>
          ) : (
            <div className="timeline-tracks" role="list" aria-label="Timeline tracks">
              {tracks.map((track) => {
                const isSelTrack = track.id === selectedTrackId;
                const el = design.elements.find((e) => e.id === track.elementId);
                return (
                  <div key={track.id} className={`timeline-track ${isSelTrack ? 'is-selected' : ''} ${el ? '' : 'is-missing'}`} role="listitem">
                    <div className="timeline-track-head">
                      <span className="timeline-track-el" title={elementName(track.elementId)}>{elementName(track.elementId)}</span>
                      <span className="timeline-track-prop">{PROPERTY_SHORT[track.property]}</span>
                      <button
                        type="button"
                        className="timeline-addkf"
                        onClick={() => addKeyframe(track)}
                        title={`Add a ${PROPERTY_LABEL[track.property].toLowerCase()} keyframe at ${(playheadRef.current / 1000).toFixed(2)}s`}
                        aria-label={`Add keyframe at playhead to ${elementName(track.elementId)} ${PROPERTY_LABEL[track.property]}`}
                      >
                        <span aria-hidden="true">+</span> keyframe
                      </button>
                      <IconButton
                        label={`Delete ${PROPERTY_LABEL[track.property]} track for ${elementName(track.elementId)}`}
                        icon="trash"
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteTrack(track.id)}
                        title="Delete track"
                      />
                    </div>
                    <div
                      className="timeline-ruler"
                      onPointerDown={(e) => {
                        if (e.target === e.currentTarget) {
                          const r = e.currentTarget.getBoundingClientRect();
                          if (r.width > 0) scrubTo(((e.clientX - r.left) / r.width) * duration);
                        }
                      }}
                    >
                      <span className="timeline-ruler-line" aria-hidden="true" />
                      {track.keyframes.map((kf) => {
                        const pct = duration > 0 ? clamp((kf.t / duration) * 100, 0, 100) : 0;
                        const active = isSelTrack && kf.id === selectedKfId;
                        return (
                          <button
                            key={kf.id}
                            type="button"
                            className={`timeline-kf ${active ? 'is-active' : ''}`}
                            style={{ left: `${pct}%` }}
                            title={`${PROPERTY_LABEL[track.property]}: ${kf.value}${PROPERTY_UNIT[track.property]} at ${(kf.t / 1000).toFixed(2)}s (${kf.easing})`}
                            aria-label={`Keyframe at ${(kf.t / 1000).toFixed(2)} seconds, value ${kf.value}`}
                            aria-pressed={active}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedTrackId(track.id);
                              setSelectedKfId(kf.id);
                              setPlaying(false);
                              setPlayhead(kf.t);
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              deleteKeyframe(track.id, kf.id);
                            }}
                          />
                        );
                      })}
                      <span className="timeline-playhead" style={{ left: `${duration > 0 ? clamp((playhead / duration) * 100, 0, 100) : 0}%` }} aria-hidden="true" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {selectedTrack && selectedKf ? (
            <div className="timeline-kf-editor" role="group" aria-label="Selected keyframe">
              <span className="timeline-kf-title">
                {elementName(selectedTrack.elementId)} · {PROPERTY_LABEL[selectedTrack.property]}
              </span>
              <label className="timeline-field">
                <span>Time</span>
                <NumberInput
                  value={round2(selectedKf.t / 1000)}
                  onChange={(v) => {
                    const t = Math.round(clamp(v, 0, duration / 1000) * 1000);
                    updateKeyframe(selectedTrack.id, selectedKf.id, { t }, `tl-kf-t:${selectedKf.id}`);
                    setPlayhead(t);
                  }}
                  min={0}
                  max={duration / 1000}
                  step={0.05}
                  suffix="s"
                  ariaLabel="Keyframe time in seconds"
                />
              </label>
              <label className="timeline-field">
                <span>Value</span>
                <NumberInput
                  value={selectedKf.value}
                  onChange={(v) => updateKeyframe(selectedTrack.id, selectedKf.id, { value: clamp(v, PROPERTY_MIN[selectedTrack.property], PROPERTY_MAX[selectedTrack.property]) }, `tl-kf-v:${selectedKf.id}`)}
                  min={PROPERTY_MIN[selectedTrack.property]}
                  max={PROPERTY_MAX[selectedTrack.property]}
                  step={PROPERTY_STEP[selectedTrack.property]}
                  suffix={PROPERTY_UNIT[selectedTrack.property] || undefined}
                  ariaLabel="Keyframe value"
                />
              </label>
              <label className="timeline-field">
                <span>Easing</span>
                <Select
                  value={selectedKf.easing}
                  onChange={(v) => updateKeyframe(selectedTrack.id, selectedKf.id, { easing: v as TimelineEasing }, `tl-kf-e:${selectedKf.id}`)}
                  options={EASINGS}
                  ariaLabel="Keyframe easing"
                />
              </label>
              <IconButton
                label="Delete selected keyframe"
                icon="trash"
                size="sm"
                variant="ghost"
                onClick={() => deleteKeyframe(selectedTrack.id, selectedKf.id)}
                title="Delete keyframe"
              />
            </div>
          ) : (
            <div className="timeline-tip">Click a keyframe marker to edit its time, value and easing. Double-click a marker to delete it.</div>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Local fallback label (avoids a circular import with the element registry). */
function ELEMENT_NAME_FALLBACK(type: string): string {
  return type
    .split('-')
    .map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p))
    .join(' ');
}
