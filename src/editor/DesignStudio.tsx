import { useEffect, useState } from 'react';
import { Button, Icon, IconButton, Select } from '../components/ui';
import { appStore, useApp } from '../store/appStore';
import { editorStore, useEditor } from '../store/editorStore';
import type { Design } from '../schema/types';
import { toast } from '../services/notify';
import { Canvas } from './CanvasBridge';
import { Inspector } from './Inspector';
import { LeftPanel } from './LeftPanel';
import { TimelinePanel } from './TimelinePanel';
import { designOwnHourCycles, hourCycleLabel } from '../clock/hourCycle';

export function DesignStudio({ onPresent, onExit }: { onPresent: (design: Design) => void; onExit: () => void }) {
  const state = useEditor();
  const app = useApp();
  const [panelOpen, setPanelOpen] = useState(true);
  const design = state.design;

  const save = (asNew: boolean) => {
    const d = editorStore.state.design;
    if (!d) return;
    if (!d.name.trim()) {
      toast({ title: 'Give your design a name first', tone: 'warn' });
      return;
    }
    const saved = appStore.saveDesign(d, { asNew });
    if (saved) editorStore.markSaved(saved);
  };

  const present = () => {
    const d = editorStore.state.design;
    if (d) onPresent(d);
  };

  const makeComponent = () => {
    const sel = editorStore.selected();
    if (!sel.length) {
      toast({ title: 'Select one or more elements first', body: 'Select the elements you want to reuse, then press Component.', tone: 'warn' });
      return;
    }
    const suggested = sel.length === 1 ? sel[0].name || 'Component' : 'Component';
    const input = window.prompt('Component name', suggested);
    if (input === null) return;
    const comp = appStore.saveComponent(input.trim() || suggested, sel);
    if (!comp) toast({ title: 'Could not save the component', body: 'Select at least one element with a visible size.', tone: 'warn' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (key === 'escape') {
        if (typing) {
          t?.blur();
          return;
        }
        if (editorStore.state.preview) {
          editorStore.togglePreview();
          return;
        }
        if (editorStore.state.selectedIds.length) editorStore.select(null);
        return;
      }
      if (mod && key === 's') {
        // Saving works even while a text field has focus (e.g. right after renaming).
        e.preventDefault();
        const d = editorStore.state.design;
        const active = document.activeElement as HTMLElement | null;
        if (active && active.classList.contains('studio-name')) active.blur();
        if (!d) return;
        if (!d.name.trim()) {
          toast({ title: 'Give your design a name first', tone: 'warn' });
          return;
        }
        const saved = appStore.saveDesign(d, { asNew: e.shiftKey });
        if (saved) editorStore.markSaved(saved);
        return;
      }
      if (typing) return;
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) editorStore.redo();
        else editorStore.undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        editorStore.redo();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        editorStore.duplicateSelected();
        return;
      }
      if (mod && key === 'c') {
        if (editorStore.state.selectedIds.length) {
          e.preventDefault();
          editorStore.copySelected();
        }
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        editorStore.paste();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        editorStore.select(editorStore.state.design?.elements.map((x) => x.id) ?? []);
        return;
      }
      if (mod && key === 'enter') {
        e.preventDefault();
        present();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        const cur = editorStore.state.zoom === 0 ? 1 : editorStore.state.zoom;
        editorStore.setZoom(Math.min(4, cur * 1.1));
        return;
      }
      if (mod && key === '-') {
        e.preventDefault();
        const cur = editorStore.state.zoom === 0 ? 1 : editorStore.state.zoom;
        editorStore.setZoom(Math.max(0.1, cur * 0.9));
        return;
      }
      if (mod && key === '0') {
        e.preventDefault();
        editorStore.setZoom(0);
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        editorStore.deleteSelected();
        return;
      }
      if (key === ' ') {
        e.preventDefault();
        editorStore.togglePreview();
        return;
      }
      if (key.startsWith('arrow')) {
        const sel = editorStore.selected().filter((x) => !x.locked);
        if (!sel.length) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
        const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
        for (const el of sel) {
          editorStore.updateElement(el.id, (cur) => ({ ...cur, position: { x: cur.position.x + dx, y: cur.position.y + dy } }), { coalesceKey: `nudge:${el.id}` });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!design) {
    return (
      <div className="page">
        <div className="empty-state">
          <Icon name="studio" size={28} />
          <h4>No design open</h4>
          <p>Pick a design in the library to start editing.</p>
          <Button variant="primary" icon="library" onClick={onExit}>Open library</Button>
        </div>
      </div>
    );
  }

  const statusText = state.isBuiltin ? 'Built-in preset · saving makes your own copy' : state.dirty ? 'Unsaved changes' : 'All changes saved';
  const statusClass = state.isBuiltin ? 'is-builtin' : state.dirty ? 'is-dirty' : '';
  const ownCycle = designOwnHourCycles(design);
  const ownFormats = ownCycle.formats.map(hourCycleLabel).join(' and ');

  return (
    <div className="studio">
      <header className="studio-top">
        <IconButton label="Back to library" icon="chevronRight" className="studio-back" onClick={onExit} style={{ transform: 'rotate(180deg)' }} />
        <IconButton label="Show or hide panels" icon="grid" className="only-narrow" onClick={() => setPanelOpen((o) => !o)} />
        <div className="studio-name-wrap">
          <input
            className="studio-name"
            value={design.name}
            aria-label="Design name"
            maxLength={80}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => editorStore.setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            }}
          />
          <span className={`studio-status ${statusClass}`}>
            <span className="dot" />
            {statusText}
          </span>
        </div>
        <div className="studio-top-sep" />
        <div className="studio-top-group">
          <IconButton label="Undo (Ctrl+Z)" icon="undo" onClick={() => editorStore.undo()} disabled={!state.past.length} />
          <IconButton label="Redo (Ctrl+Y)" icon="redo" onClick={() => editorStore.redo()} disabled={!state.future.length} />
        </div>
        <div className="studio-top-sep hide-md" />
        <div className="studio-top-group hide-md">
          <IconButton label="Replay animations" icon="reset" onClick={() => editorStore.replayAnimations()} />
          <Button size="sm" variant={state.preview ? 'accentSoft' : 'ghost'} icon="eye" onClick={() => editorStore.togglePreview()}>
            {state.preview ? 'Editing' : 'Preview'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon="front"
            onClick={makeComponent}
            disabled={!state.selectedIds.length}
            title="Save the selected elements as a reusable component"
            aria-label="Make a reusable component from the selection"
          >
            Component
          </Button>
        </div>
        <div className="studio-top-spacer" />
        {!state.isBuiltin ? (
          <IconButton label="Save as new copy (Ctrl+Shift+S)" icon="copy" onClick={() => save(true)} className="hide-md" />
        ) : null}
        <Button variant="default" icon="save" onClick={() => save(false)} title="Save (Ctrl+S)" aria-label={state.isBuiltin ? 'Save as new' : 'Save'}>
          {state.isBuiltin ? 'Save as new' : 'Save'}
        </Button>
        <Button variant="primary" icon="play" onClick={present} title="Open the fullscreen clock (Ctrl+Enter)" aria-label="Go fullscreen">
          Go fullscreen
        </Button>
      </header>

      <div className="studio-body">
        <div className={panelOpen ? '' : 'panel-left is-collapsed'} style={{ display: 'contents' }}>
          <LeftPanel />
        </div>
        <div className="studio-center">
          {ownCycle.count > 0 ? (
            <div className="studio-format-note" role="note">
              <Icon name="clock" size={14} />
              <span>
                <strong>Own time format: {ownFormats}.</strong> {ownCycle.count} clock {ownCycle.count === 1 ? 'element uses its own format' : 'elements use their own format'} and {ownCycle.count === 1 ? 'ignores' : 'ignore'} Settings → Time → Hour cycle.
              </span>
              <button type="button" className="link-btn" onClick={() => editorStore.useAppHourCycle()}>
                Use app setting
              </button>
            </div>
          ) : null}
          <Canvas onPresent={present} />
          <TimelinePanel />
        </div>
        <Inspector />
      </div>

      <footer className="studio-bottom">
        <div className="zoom-group">
          <IconButton
            label="Zoom out"
            icon="zoomOut"
            size="sm"
            onClick={() => {
              const cur = state.zoom === 0 ? 0.6 : state.zoom;
              editorStore.setZoom(Math.max(0.1, cur * 0.9));
            }}
          />
          <button
            type="button"
            className="zoom-pct"
            title="Toggle 100% / Fit"
            onClick={() => editorStore.setZoom(state.zoom === 0 ? 1 : 0)}
          >
            {state.zoom === 0 ? 'Fit' : `${Math.round(state.zoom * 100)}%`}
          </button>
          <IconButton
            label="Zoom in"
            icon="zoomIn"
            size="sm"
            onClick={() => {
              const cur = state.zoom === 0 ? 0.6 : state.zoom;
              editorStore.setZoom(Math.min(4, cur * 1.1));
            }}
          />
          <IconButton label="Fit to view" icon="fit" size="sm" active={state.zoom === 0} onClick={() => editorStore.setZoom(0)} />
        </div>
        <span className="sep" />
        <span>{design.canvas.width} × {design.canvas.height}</span>
        <span className="sep hide-sm" />
        <span className="hide-sm">{design.elements.length} {design.elements.length === 1 ? 'element' : 'elements'}</span>
        <span className="sep hide-sm" />
        <span className="hide-sm">{state.preview ? 'Clean preview — press Space to edit' : 'Drag to move · Shift+click to multi-select · Arrow keys nudge'}</span>
        <span className="grow" />
        <span className="hide-sm">{app.settings.theme === 'dark' ? 'Dark studio' : 'Light studio'}</span>
      </footer>
    </div>
  );
}
