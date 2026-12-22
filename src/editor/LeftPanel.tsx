import { useState } from 'react';
import { StageSurface } from '../clock/Stage';
import { Icon } from '../components/ui';
import { ELEMENT_CATEGORIES, ELEMENT_REGISTRY } from '../elements/registry';
import { BUILTIN_PRESETS } from '../presets';
import { newId } from '../schema/defaults';
import type { Design, ElementType } from '../schema/types';
import { useApp } from '../store/appStore';
import { editorStore, useEditor } from '../store/editorStore';
import { toast } from '../services/notify';

type Tab = 'elements' | 'layers' | 'presets';

export function LeftPanel() {
  const [tab, setTab] = useState<Tab>('elements');
  const state = useEditor();
  const design = state.design;
  if (!design) return null;
  const layers = [...design.elements].sort((a, b) => b.z - a.z);

  return (
    <aside className="panel-left" aria-label="Elements, layers and presets">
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
                    <StageSurface design={p} settings={useApp().settings} />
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
      </div>
    </aside>
  );
}

function ElementsTab() {
  const add = (type: ElementType) => {
    editorStore.addElement(type);
    editorStore.setFlag('preview', false);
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
