import { useState } from 'react';
import { StageSurface } from '../clock/Stage';
import { Button, Icon, IconButton } from '../components/ui';
import { ELEMENT_CATEGORIES, ELEMENT_REGISTRY } from '../elements/registry';
import { BUILTIN_PRESETS } from '../presets';
import { newId } from '../schema/defaults';
import type { Design, ElementType } from '../schema/types';
import { appStore, useApp } from '../store/appStore';
import { editorStore, useEditor } from '../store/editorStore';
import { toast } from '../services/notify';

type Tab = 'elements' | 'layers' | 'presets' | 'history';

export function LeftPanel() {
  const [tab, setTab] = useState<Tab>('elements');
  const state = useEditor();
  const app = useApp();
  const design = state.design;
  if (!design) return null;
  const layers = [...design.elements].sort((a, b) => b.z - a.z);

  return (
    <aside className="panel-left" aria-label="Elements, layers, presets and version history">
      <div className="left-tabs" role="tablist" aria-label="Panel">
        <button type="button" role="tab" aria-selected={tab === 'elements'} className={`left-tab ${tab === 'elements' ? 'is-active' : ''}`} onClick={() => setTab('elements')}>
          <Icon name="plus" size={13} /> Elements
        </button>
        <button type="button" role="tab" aria-selected={tab === 'layers'} className={`left-tab ${tab === 'layers' ? 'is-active' : ''}`} onClick={() => setTab('layers')}>
          <Icon name="front" size={13} /> Layers
        </button>
        <button type="button" role="tab" aria-selected={tab === 'presets'} className={`left-tab ${tab === 'presets' ? 'is-active' : ''}`} onClick={() => setTab('presets')}>
          <Icon name="sparkles" size={13} /> Presets
        </button>
        <button type="button" role="tab" aria-selected={tab === 'history'} className={`left-tab ${tab === 'history' ? 'is-active' : ''}`} onClick={() => setTab('history')}>
          <Icon name="reset" size={13} /> History
        </button>
      </div>
      <div className="left-content">
        {tab === 'elements' ? <ElementsTab /> : null}
        {tab === 'layers' ? (
          <>
            <div className="panel-title"><span>Layers</span><span>{layers.length}</span></div>
            {layers.length === 0 ? (
              <div className="ins-empty-note">This design has no elements yet. Add one from the Elements tab.</div>
            ) : (
              <div className="layer-list" role="listbox" aria-label="Layers" aria-multiselectable="true">
                {layers.map((el) => {
                  const selected = state.selectedIds.includes(el.id);
                  return (
                    <div
                      key={el.id}
                      role="option"
                      aria-selected={selected}
                      tabIndex={0}
                      className={`layer-row ${selected ? 'is-selected' : ''} ${!el.visible ? 'is-hidden' : ''}`}
                      onClick={(e) => editorStore.select(el.id, e.shiftKey)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          editorStore.select(el.id, e.shiftKey);
                        }
                      }}
                    >
                      <span className="layer-glyph">{ELEMENT_REGISTRY[el.type].short}</span>
                      <span className="layer-name">{el.name || ELEMENT_REGISTRY[el.type].label}</span>
                      <button type="button" className={`layer-btn ${el.visible ? '' : 'is-on'}`} title={el.visible ? 'Hide element' : 'Show element'} aria-label={el.visible ? 'Hide element' : 'Show element'} onClick={(e) => { e.stopPropagation(); editorStore.toggleVisible(el.id); }}>
                        <Icon name={el.visible ? 'eye' : 'eyeOff'} size={13} />
                      </button>
                      <button type="button" className={`layer-btn ${el.locked ? 'is-on' : ''}`} title={el.locked ? 'Unlock element' : 'Lock element'} aria-label={el.locked ? 'Unlock element' : 'Lock element'} onClick={(e) => { e.stopPropagation(); editorStore.toggleLock(el.id); }}>
                        <Icon name={el.locked ? 'lock' : 'unlock'} size={13} />
                      </button>
                      <button type="button" className="layer-btn" title="Bring forward" aria-label="Bring forward" onClick={(e) => { e.stopPropagation(); editorStore.moveLayer(el.id, 'up'); }}>
                        <Icon name="up" size={13} />
                      </button>
                      <button type="button" className="layer-btn" title="Send backward" aria-label="Send backward" onClick={(e) => { e.stopPropagation(); editorStore.moveLayer(el.id, 'down'); }}>
                        <Icon name="down" size={13} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="ins-tip" style={{ marginTop: '0.8rem' }}>
              <Icon name="front" size={13} /> Top of the list draws in front. Use the arrows to reorder layers.
            </div>
          </>
        ) : null}
        {tab === 'presets' ? (
          <>
            <div className="panel-title"><span>Apply a preset</span><span>{BUILTIN_PRESETS.length}</span></div>
            <div className="preset-list">
              {BUILTIN_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className="preset-row"
                  title={`Load “${p.name}” into this canvas (undo with Ctrl+Z)`}
                  onClick={() => {
                    editorStore.update((d) => ({
                      ...d,
                      canvas: JSON.parse(JSON.stringify(p.canvas)),
                      theme: { ...p.theme },
                      elements: p.elements.map((e) => ({ ...(JSON.parse(JSON.stringify(e)) as typeof e), id: newId('el') })),
                    }));
                    editorStore.select(null);
                    toast({ title: 'Preset applied', body: `${p.name} is now on your canvas. Press Ctrl+Z to undo.`, tone: 'success' });
                  }}
                >
                  <span className="preset-thumb">
                    <StageSurface design={p} settings={app.settings} />
                  </span>
                  <span className="preset-row-info">
                    <span>{p.name}</span>
                    <em>{p.family}</em>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : null}
        {tab === 'history' ? <HistoryTab designId={design.id} /> : null}
      </div>
    </aside>
  );
}

const VERSION_REASON_LABEL: Record<string, string> = {
  save: 'Auto (before save)',
  manual: 'Saved by you',
  restore: 'Restored',
  'before-restore': 'Before restore',
};

function HistoryTab({ designId }: { designId: string }) {
  const app = useApp();
  const versions = app.history.filter((v) => v.designId === designId);

  const saveVersion = () => {
    const draft = editorStore.state.design;
    if (!draft) return;
    appStore.snapshotDraft(draft);
  };

  const restoreVersion = (id: string) => {
    const ok = window.confirm('Restore this version? The current content is saved as a version first.');
    if (!ok) return;
    const restored = appStore.restoreVersion(id);
    if (restored) {
      editorStore.open(restored);
      editorStore.setFlag('preview', false);
    }
  };

  return (
    <>
      <div className="panel-title">
        <span>Version history</span>
        <span>{versions.length}</span>
      </div>
      <div className="history-tools">
        <Button size="sm" variant="default" icon="save" onClick={saveVersion} title="Save a manual snapshot of the current draft">Save version</Button>
      </div>
      {versions.length === 0 ? (
        <div className="ins-empty-note">
          No versions yet. Press “Save version” to keep a snapshot of this design. Saving a design also keeps the previous content here.
        </div>
      ) : (
        <div className="history-list" role="list" aria-label="Saved versions">
          {versions.map((v) => (
            <div className="history-row" role="listitem" key={v.id}>
              <div className="history-info">
                <span className="history-label">{v.label || 'Version'}</span>
                <span className="history-meta">
                  {new Date(v.savedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} ·{' '}
                  {VERSION_REASON_LABEL[v.reason] ?? v.reason} · {v.design.elements.length} {v.design.elements.length === 1 ? 'element' : 'elements'}
                </span>
              </div>
              <div className="history-actions">
                <IconButton label={`Restore version ${v.label || v.savedAt}`} icon="reset" size="sm" onClick={() => restoreVersion(v.id)} title="Restore this version" />
                <IconButton label={`Delete version ${v.label || v.savedAt}`} icon="trash" size="sm" variant="ghost" onClick={() => appStore.deleteVersion(v.id)} title="Delete this version" />
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="ins-tip" style={{ marginTop: '0.8rem' }}>
        <Icon name="reset" size={13} /> Restoring a built-in preset makes a new editable design. Versions are kept on this device.
      </div>
    </>
  );
}

function ElementsTab() {
  const app = useApp();
  const add = (type: ElementType) => {
    editorStore.addElement(type);
    editorStore.setFlag('preview', false);
  };
  const insertComponent = (id: string, name: string, width: number, height: number) => {
    editorStore.addElement('component', { componentId: id, label: name }, {}, { size: { width, height } });
    editorStore.setFlag('preview', false);
  };
  const removeComponent = (id: string, name: string) => {
    if (!window.confirm(`Delete component “${name}”? Designs that use it will show a placeholder.`)) return;
    appStore.deleteComponent(id);
    toast({ title: 'Component deleted', body: name, tone: 'success' });
  };
  return (
    <>
      {ELEMENT_CATEGORIES.map((cat) => {
        const items = (Object.keys(ELEMENT_REGISTRY) as ElementType[]).filter((t) => ELEMENT_REGISTRY[t].category === cat);
        return (
          <div className="palette-cat" key={cat}>
            <div className="panel-title"><span>{cat}</span><span>{items.length}</span></div>
            <div className="palette-grid">
              {items.map((t) => {
                const def = ELEMENT_REGISTRY[t];
                return (
                  <button type="button" key={t} className="palette-item" title={def.description} onClick={() => add(t)}>
                    <span className="palette-glyph">{def.short}</span>
                    <span className="palette-name">{def.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="palette-cat components-cat">
        <div className="panel-title"><span>Components</span><span>{app.components.length}</span></div>
        {app.components.length === 0 ? (
          <div className="ins-empty-note">Group elements into a reusable component from the canvas toolbar.</div>
        ) : (
          <div className="component-list" role="list" aria-label="Reusable components">
            {app.components.map((comp) => (
              <div className="component-row" role="listitem" key={comp.id}>
                <div className="component-info">
                  <span className="component-name" title={comp.name}>{comp.name}</span>
                  <span className="component-meta">
                    {comp.width} × {comp.height} · {comp.elements.length} {comp.elements.length === 1 ? 'element' : 'elements'}
                    {comp.source === 'plugin' ? ' · Plugin' : ''}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="default"
                  icon="plus"
                  onClick={() => insertComponent(comp.id, comp.name, comp.width, comp.height)}
                  title={`Insert “${comp.name}” on the canvas`}
                  aria-label={`Insert component ${comp.name}`}
                >
                  Insert
                </Button>
                <IconButton
                  label={`Delete component ${comp.name}`}
                  icon="trash"
                  size="sm"
                  variant="ghost"
                  onClick={() => removeComponent(comp.id, comp.name)}
                  title="Delete component"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export function applyPresetToDraft(preset: Design): Partial<Design> {
  return {
    canvas: JSON.parse(JSON.stringify(preset.canvas)),
    theme: { ...preset.theme },
    elements: preset.elements.map((e) => ({ ...(JSON.parse(JSON.stringify(e)) as typeof e), id: newId('el') })),
  };
}
