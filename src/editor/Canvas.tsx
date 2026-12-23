import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Stage } from '../clock/Stage';
import { adaptDesignToTheme, resolveClockTheme } from '../clock/palette';
import { Icon } from '../components/ui';
import { editorStore, useEditor } from '../store/editorStore';
import { useApp } from '../store/appStore';
import type { Design, DesignElement } from '../schema/types';
import { ELEMENT_REGISTRY } from '../elements/registry';
import { newId } from '../schema/defaults';
import { ASPECT_CLASSES, ASPECT_LABELS, ASPECT_LONG_LABELS, PREVIEW_VIEWPORTS, resolveResponsiveDesign, safeRectFor } from '../layout/responsive';
import { useTimelinePreview } from './TimelinePanel';
import { elementsAtPoint, nextStackElement } from './stackPick';
import { nightDimmingForDisplay, nightDimmingPreview } from '../services/alwaysOnCare';

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MIN_SIZE = 16;

export function EditorCanvas({ onPresent }: { onPresent: () => void }) {
  const state = useEditor();
  const app = useApp();
  const timelinePreview = useTimelinePreview();
  const design = state.design;
  const wrapRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.5);
  const [dragging, setDragging] = useState(false);
  // Last click used for repeat-click cycling through overlapping elements.
  const lastClick = useRef<{ key: string; x: number; y: number; id: string } | null>(null);

  const themedDesign = useMemo(() => (design ? adaptDesignToTheme(design, resolveClockTheme(app.settings)) : null), [design, app.settings]);
  const nightPreview = useMemo(() => nightDimmingPreview(nightDimmingForDisplay(app.settings.care, 'primary')), [app.settings.care]);
  const previewViewport = useMemo(() => {
    const baseW = design?.canvas.width ?? 1920;
    const baseH = design?.canvas.height ?? 1080;
    if (state.layoutClass === 'wide') {
      return baseW / baseH >= 16 / 9 - 0.01 ? { width: baseW, height: baseH } : PREVIEW_VIEWPORTS.wide;
    }
    return PREVIEW_VIEWPORTS[state.layoutClass];
  }, [design?.canvas.width, design?.canvas.height, state.layoutClass]);
  const resolved = useMemo(
    () => (themedDesign ? resolveResponsiveDesign(themedDesign, previewViewport, { classOverride: state.layoutClass }) : null),
    [themedDesign, previewViewport.width, previewViewport.height, state.layoutClass]
  );
  const W = resolved?.canvas.width ?? 1920;
  const H = resolved?.canvas.height ?? 1080;
  const editable = state.layoutClass === 'wide' && !!design && W === design.canvas.width && H === design.canvas.height;

  useLayoutEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const compute = () => {
      const r = node.getBoundingClientRect();
      const f = Math.min((r.width - 76) / W, (r.height - 100) / H);
      setFit(Math.max(0.04, Math.min(2, f)));
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(node);
    return () => ro.disconnect();
  }, [W, H]);

  const scale = state.zoom === 0 ? fit : state.zoom;

  // Ctrl + wheel zoom (non-passive listener so we can prevent browser zoom)
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const cur = editorStore.state.zoom === 0 ? fit : editorStore.state.zoom;
      const next = Math.max(0.1, Math.min(4, cur * (e.deltaY < 0 ? 1.1 : 0.9)));
      editorStore.setZoom(next);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [fit]);

  const toLogical = useCallback((clientX: number, clientY: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: (clientX - rect.left) / scale, y: (clientY - rect.top) / scale };
  }, [scale]);

  const hitTests = useCallback((px: number, py: number): DesignElement[] => {
    const els = resolved?.elements;
    if (!els) return [];
    return elementsAtPoint(els, px, py);
  }, [resolved]);

  /* -------------------- Drag & resize interaction -------------------- */

  const beginDrag = (e: React.PointerEvent, primary: DesignElement, onClickNoMove?: () => void) => {
    const d = editorStore.state.design;
    if (!d || !editable) return;
    const snapshot = d;
    const sel = editorStore.state.selectedIds;
    const moving = d.elements.filter((el) => sel.includes(el.id) && !el.locked);
    if (!moving.length) return;
    const start = toLogical(e.clientX, e.clientY);
    const orig = new Map(moving.map((el) => [el.id, { x: el.position.x, y: el.position.y }]));
    const others = d.elements.filter((el) => el.visible && !sel.includes(el.id));
    let moved = false;
    setDragging(true);
    editorStore.setGuides({ v: [], h: [] });

    const onMove = (ev: PointerEvent) => {
      const p = toLogical(ev.clientX, ev.clientY);
      let dx = p.x - start.x;
      let dy = p.y - start.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !moved) return;
      moved = true;
      const o = orig.get(primary.id)!;
      const snap = editorStore.state.snap;
      const threshold = 8 / scale + 2;
      const guides: { v: number[]; h: number[] } = { v: [], h: [] };
      if (snap) {
        // 1) grid
        let nx = Math.round((o.x + dx) / 10) * 10;
        let ny = Math.round((o.y + dy) / 10) * 10;
        // 2) center + other element centers
        const xCands: { v: number; guide: boolean }[] = [
          { v: W / 2, guide: true },
          ...others.map((el) => ({ v: el.position.x, guide: true })),
          ...others.flatMap((el) => [
            { v: el.position.x - el.size.width / 2 + primary.size.width / 2, guide: false },
            { v: el.position.x + el.size.width / 2 - primary.size.width / 2, guide: false },
          ]),
        ];
        const yCands: { v: number; guide: boolean }[] = [
          { v: H / 2, guide: true },
          ...others.map((el) => ({ v: el.position.y, guide: true })),
          ...others.flatMap((el) => [
            { v: el.position.y - el.size.height / 2 + primary.size.height / 2, guide: false },
            { v: el.position.y + el.size.height / 2 - primary.size.height / 2, guide: false },
          ]),
        ];
        let bestX: number | null = null;
        let bestXd = threshold;
        for (const c of xCands) {
          const dist = Math.abs(o.x + dx - c.v);
          if (dist < bestXd) {
            bestXd = dist;
            bestX = c.v;
            if (c.guide) guides.v.push(c.v);
          }
        }
        let bestY: number | null = null;
        let bestYd = threshold;
        for (const c of yCands) {
          const dist = Math.abs(o.y + dy - c.v);
          if (dist < bestYd) {
            bestYd = dist;
            bestY = c.v;
            if (c.guide) guides.h.push(c.v);
          }
        }
        if (bestX !== null) nx = bestX;
        if (bestY !== null) ny = bestY;
        dx = nx - o.x;
        dy = ny - o.y;
      }
      editorStore.setGuides(guides);
      for (const el of moving) {
        const base = orig.get(el.id)!;
        editorStore.updateElement(el.id, (cur) => ({ ...cur, position: { x: Math.round((base.x + dx) * 10) / 10, y: Math.round((base.y + dy) * 10) / 10 } }), { history: false });
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDragging(false);
      editorStore.setGuides({ v: [], h: [] });
      if (moved) editorStore.pushSnapshot(snapshot);
      else if (ev.type === 'pointerup') onClickNoMove?.();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const beginResize = (e: React.PointerEvent, handle: Handle, el: DesignElement) => {
    const d = editorStore.state.design;
    if (!d || el.locked || !editable) return;
    const snapshot = d;
    const start = toLogical(e.clientX, e.clientY);
    const oL = el.position.x - el.size.width / 2;
    const oT = el.position.y - el.size.height / 2;
    const oR = el.position.x + el.size.width / 2;
    const oB = el.position.y + el.size.height / 2;
    const aspect = el.size.width / Math.max(1, el.size.height);
    let changed = false;
    setDragging(true);

    const onMove = (ev: PointerEvent) => {
      const p = toLogical(ev.clientX, ev.clientY);
      const dx = p.x - start.x;
      const dy = p.y - start.y;
      let l = oL;
      let t = oT;
      let r = oR;
      let b = oB;
      if (handle.includes('w')) l = Math.min(oR - MIN_SIZE, oL + dx);
      if (handle.includes('e')) r = Math.max(oL + MIN_SIZE, oR + dx);
      if (handle.includes('n')) t = Math.min(oB - MIN_SIZE, oT + dy);
      if (handle.includes('s')) b = Math.max(oT + MIN_SIZE, oB + dy);
      if (ev.shiftKey) {
        // Keep aspect ratio on corner handles
        if (handle.length === 2) {
          const w = r - l;
          const h = b - t;
          if (w / Math.max(1, h) > aspect) {
            const nh = w / aspect;
            if (handle.includes('n')) t = b - nh;
            else b = t + nh;
          } else {
            const nw = h * aspect;
            if (handle.includes('w')) l = r - nw;
            else r = l + nw;
          }
        }
      }
      if (editorStore.state.snap) {
        if (handle.includes('w')) l = Math.round(l / 10) * 10;
        if (handle.includes('e')) r = Math.round(r / 10) * 10;
        if (handle.includes('n')) t = Math.round(t / 10) * 10;
        if (handle.includes('s')) b = Math.round(b / 10) * 10;
      }
      const width = Math.max(MIN_SIZE, Math.round(r - l));
      const height = Math.max(MIN_SIZE, Math.round(b - t));
      const x = Math.round((l + r) / 2);
      const y = Math.round((t + b) / 2);
      changed = true;
      editorStore.updateElement(el.id, (cur) => ({ ...cur, position: { x, y }, size: { width, height } }), { history: false });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDragging(false);
      if (changed) editorStore.pushSnapshot(snapshot);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onFramePointerDown = (e: React.PointerEvent) => {
    if (state.preview || e.button !== 0) return;
    const target = e.target as HTMLElement;
    const handle = target.dataset.handle as Handle | undefined;
    if (handle) {
      const sel = editorStore.selected();
      if (sel.length === 1 && editable) {
        e.preventDefault();
        e.stopPropagation();
        beginResize(e, handle, sel[0]);
      }
      return;
    }
    const p = toLogical(e.clientX, e.clientY);
    const hits = hitTests(p.x, p.y);
    const hit = hits[0];
    if (!hit) {
      lastClick.current = null;
      editorStore.select(null);
      return;
    }
    e.preventDefault();
    if (e.shiftKey) {
      lastClick.current = null;
      editorStore.select(hit.id, true);
      return;
    }
    // Non-wide shapes are preview-only: select by resolved box, never move base canvas values.
    if (!editable) {
      editorStore.select(hit.id);
      return;
    }
    const selected = editorStore.state.selectedIds;
    const stackKey = hits.map((h) => h.id).join('|');
    const prev = lastClick.current;
    const sameSpot = !!prev && prev.key === stackKey && Math.abs(prev.x - p.x) < 6 && Math.abs(prev.y - p.y) < 6;

    if (e.altKey) {
      // Alt+click cycles through every element under the pointer, topmost first, and can drag the picked one.
      const current = selected.length === 1 && hits.some((h) => h.id === selected[0]) ? selected[0] : null;
      const pick = hits.length > 1 ? (nextStackElement(hits, current) ?? hit) : hit;
      lastClick.current = { key: stackKey, x: p.x, y: p.y, id: pick.id };
      if (!selected.includes(pick.id) || selected.length !== 1) editorStore.select(pick.id);
      if (!pick.locked) beginDrag(e, pick);
      return;
    }

    // Plain press drags the element under the pointer. If a deeper element of the same stack is
    // already selected (from a cycle), keep dragging that one; it only advances on a real click.
    const inStack = selected.length === 1 ? hits.findIndex((h) => h.id === selected[0]) : -1;
    const primary = inStack >= 0 && hits.length > 1 ? hits[inStack] : hit;
    if (!selected.includes(primary.id)) editorStore.select(primary.id);

    // A press and release on the same spot with no movement walks down the stack (and wraps).
    const canCycle = hits.length > 1 && sameSpot && selected.length === 1 && selected[0] === prev?.id;
    if (!canCycle) {
      lastClick.current = { key: stackKey, x: p.x, y: p.y, id: primary.id };
      if (primary.locked) return;
      beginDrag(e, primary);
      return;
    }
    if (primary.locked) {
      const next = nextStackElement(hits, primary.id) ?? primary;
      if (next.id !== primary.id) editorStore.select(next.id);
      lastClick.current = { key: stackKey, x: p.x, y: p.y, id: next.id };
      return;
    }
    lastClick.current = { key: stackKey, x: p.x, y: p.y, id: primary.id };
    beginDrag(e, primary, () => {
      const next = nextStackElement(hits, primary.id) ?? primary;
      if (next.id !== primary.id) editorStore.select(next.id);
      lastClick.current = { key: stackKey, x: p.x, y: p.y, id: next.id };
    });
  };

  if (!design || !resolved) return null;

  const resolvedEls = resolved.elements;
  const selectedEls = resolvedEls.filter((el) => state.selectedIds.includes(el.id));
  const single = selectedEls.length === 1 ? selectedEls[0] : null;
  const safe = safeRectFor(W, H, state.layoutClass, design.canvas.safeAreas);
  const previewOnly = !editable;

  return (
    <div className="canvas-wrap" ref={wrapRef}>
      <div className="canvas-hud">
        {state.preview ? (
          <span className="hud-pill is-accent hud-info"><Icon name="eye" size={13} /> Clean preview · canvas only</span>
        ) : previewOnly ? (
          <span className="hud-pill hud-info"><Icon name="eye" size={13} /> {ASPECT_LONG_LABELS[state.layoutClass]} preview · choose Wide to move elements</span>
        ) : (
          <span className="hud-pill hud-info"><Icon name="studio" size={13} /> Editing · drag to move, handles to resize</span>
        )}
        {single && !state.preview ? (
          <span className="hud-pill hud-info">
            {ELEMENT_REGISTRY[single.type].label} · {Math.round(single.size.width)} × {Math.round(single.size.height)}
          </span>
        ) : null}
        {state.nightPreview ? (
          <span className="hud-pill is-accent hud-info" data-night-preview-pill>
            <Icon name="moon" size={13} /> Night dimming preview · {nightPreview.percent}% dim · {nightPreview.warmthPercent}% warm
          </span>
        ) : null}
      </div>
      {!state.preview ? (
        <div className="canvas-shape-bar" role="group" aria-label="Layout shape preview">
          {ASPECT_CLASSES.map((cls) => (
            <button
              key={cls}
              type="button"
              className={`hud-pill shape-tab ${state.layoutClass === cls ? 'is-accent' : ''}`}
              aria-pressed={state.layoutClass === cls}
              title={`Preview ${ASPECT_LONG_LABELS[cls]}`}
              onClick={() => editorStore.setLayoutClass(cls)}
            >
              {ASPECT_LABELS[cls]}
            </button>
          ))}
        </div>
      ) : null}
      <div className="canvas-hud-right">
        <button
          type="button"
          aria-label="Preview night dimming"
          aria-pressed={state.nightPreview}
          className={`hud-pill hud-tool ${state.nightPreview ? 'is-accent' : ''}`}
          onClick={() => editorStore.setFlag('nightPreview', !state.nightPreview)}
          title={`Preview night dimming (${nightPreview.percent}% dim, ${nightPreview.warmthPercent}% warm)`}
        >
          <Icon name="moon" size={14} />
        </button>
        {!state.preview ? (
          <>
            <button type="button" aria-label="Show grid" aria-pressed={state.showGrid} className={`hud-pill hud-tool ${state.showGrid ? 'is-accent' : ''}`} onClick={() => editorStore.setFlag('showGrid', !state.showGrid)} title="Show grid">
              <Icon name="grid" size={14} />
            </button>
            <button type="button" aria-label="Show safe area" aria-pressed={state.showSafe} className={`hud-pill hud-tool ${state.showSafe ? 'is-accent' : ''}`} onClick={() => editorStore.setFlag('showSafe', !state.showSafe)} title="Show safe area">
              <Icon name="fit" size={14} />
            </button>
            <button type="button" aria-label="Snap to grid and centers" aria-pressed={state.snap} className={`hud-pill hud-tool ${state.snap ? 'is-accent' : ''}`} onClick={() => editorStore.setFlag('snap', !state.snap)} title="Snap to grid and centers">
              <Icon name="sparkles" size={14} />
            </button>
          </>
        ) : null}
        <button type="button" className="hud-pill hud-tool" onClick={() => editorStore.togglePreview()} title={state.preview ? 'Back to editing (Space)' : 'Clean preview (Space)'} aria-label={state.preview ? 'Back to editing' : 'Clean preview'}>
          <Icon name={state.preview ? 'edit' : 'eye'} size={14} />
        </button>
        <button type="button" className="hud-pill is-accent" onClick={onPresent} title="Open the fullscreen clock (Ctrl+Enter)">
          <Icon name="play" size={13} filled /> Present
        </button>
      </div>

      <div
        className="canvas-scroll"
        onPointerDown={(e) => {
          if (e.target === e.currentTarget && !state.preview) editorStore.select(null);
        }}
      >
        <div
          ref={frameRef}
          className={`canvas-frame ${state.preview ? 'is-preview' : ''} ${dragging ? 'is-dragging' : ''}`}
          style={{ width: W * scale, height: H * scale }}
          onPointerDown={onFramePointerDown}
          data-testid="canvas-frame"
        >
          <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: 'top left', position: 'absolute', left: 0, top: 0 }}>
            <Stage design={resolved} settings={app.settings} playing playKey={state.playKey} timelineTime={timelinePreview === null ? -1 : timelinePreview}>
              <div className="ed-overlay">
                {state.showGrid && !state.preview ? <div className="ed-grid" /> : null}
                {state.showSafe && !state.preview ? (
                  <div className="ed-safe" data-shape={ASPECT_LABELS[state.layoutClass]} style={{ inset: 'auto', left: safe.x, top: safe.y, width: safe.width, height: safe.height }} />
                ) : null}
                {!state.preview
                  ? selectedEls.map((el) => {
                      const isSingle = selectedEls.length === 1;
                      const left = el.position.x - el.size.width / 2;
                      const top = el.position.y - el.size.height / 2;
                      return (
                        <div
                          key={el.id}
                          className={`ed-box ${el.locked ? 'is-locked' : ''} ${isSingle ? '' : 'is-secondary'}`}
                          style={{
                            left,
                            top,
                            width: el.size.width,
                            height: el.size.height,
                            transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                            transformOrigin: 'center center',
                          }}
                        >
                          {isSingle ? (
                            <span className={`ed-tag ${el.locked ? 'is-locked' : ''}`}>
                              {el.locked ? 'Locked · ' : ''}
                              {el.name || ELEMENT_REGISTRY[el.type].label}
                              {el.rotation ? ` · ${Math.round(el.rotation)}°` : ''}
                            </span>
                          ) : null}
                          {isSingle && !el.locked && editable
                            ? HANDLES.map((h) => <span key={h} className="ed-handle" data-handle={h} />)
                            : null}
                        </div>
                      );
                    })
                  : null}
                {state.guides.v.map((x, i) => (
                  <div key={`v${i}`} className="ed-guide is-v" style={{ left: x }} />
                ))}
                {state.guides.h.map((y, i) => (
                  <div key={`h${i}`} className="ed-guide is-h" style={{ top: y }} />
                ))}
              </div>
            </Stage>
            {state.nightPreview ? (
              <div className="ed-night-preview" aria-hidden="true" data-ed-night-preview data-dim={nightPreview.dimOpacity} data-warm={nightPreview.warmthOpacity}>
                <div className="care-warm" style={{ opacity: nightPreview.warmthOpacity }} />
                <div className="care-dim" style={{ opacity: nightPreview.dimOpacity }} />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Snapshot helper used by undo/redo keyboard handling in tests. */
export function cloneDesign(d: Design): Design {
  const c: Design = JSON.parse(JSON.stringify(d));
  c.id = newId('snap') && c.id;
  return c;
}
