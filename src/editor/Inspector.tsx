import { useMemo, useRef, useState } from 'react';
import { FieldControl } from './fields';
import {
  Button,
  ColorField,
  Field,
  GradientEditor,
  Icon,
  IconButton,
  NumberInput,
  Section,
  Segmented,
  Select,
  Slider,
  TextArea,
  TextInput,
  Toggle,
} from '../components/ui';
import { editorStore, useEditor } from '../store/editorStore';
import { listShaders } from '../clock/shaderRegistry';
import { sanitizeShaderGlsl } from '../services/shaderCode';
import { applyAccentChange } from './accent';
import type { Design, DesignElement, DesignVariant, ElementLayoutRule, TransitionType } from '../schema/types';
import { FONT_OPTIONS, FONT_STACKS } from '../schema/types';
import { ASPECT_CLASSES, ASPECT_LABELS, defaultRuleForGeometry, safeAreaForClass } from '../layout/responsive';
import { defaultGradient, newId } from '../schema/defaults';
import { ELEMENT_REGISTRY, setPath } from '../elements/registry';
import { importFontFile, importImageFile, listStoredFonts } from '../storage/state';
import { toast } from '../services/notify';
import { normalizeHex } from '../components/color';
import { cleanupUnusedVideoAssets, collectDesignVideoAssetIds, importVideoFile, useVideoAsset, videoDisplayState } from '../services/videoBackground';
import { appStore } from '../store/appStore';
import { hourCycleConfigKey, hourCycleLabel, ownHourCycle } from '../clock/hourCycle';

export function Inspector() {
  const state = useEditor();
  const design = state.design;
  if (!design) return null;
  const selected = design.elements.filter((e) => state.selectedIds.includes(e.id));
  return (
    <aside className="panel-right" aria-label="Inspector">
      {selected.length === 1 ? (
        <ElementInspector el={selected[0]} design={design} />
      ) : selected.length > 1 ? (
        <MultiInspector count={selected.length} />
      ) : (
        <DesignInspector design={design} />
      )}
    </aside>
  );
}

/* ============================== Element inspector ============================== */

function ElementInspector({ el, design }: { el: DesignElement; design: Design }) {
  const def = ELEMENT_REGISTRY[el.type];
  const state = useEditor();
  const [fontTick, setFontTick] = useState(0);
  const fontInput = useRef<HTMLInputElement>(null);
  const [floatTick] = useState(0);
  void floatTick;

  const setCfg = (key: string, value: unknown) =>
    editorStore.updateElement(el.id, (e) => ({ ...e, config: { ...e.config, [key]: value } }), { coalesceKey: `${el.id}:cfg:${key}` });
  const setStyle = (path: string, value: unknown) =>
    editorStore.updateElement(el.id, (e) => ({ ...e, style: setPath(e.style, path, value) }), { coalesceKey: `${el.id}:style:${path}` });
  const setRoot = (patch: Partial<DesignElement>, key: string) =>
    editorStore.updateElement(el.id, (e) => ({ ...e, ...patch }), { coalesceKey: `${el.id}:${key}` });
  const s = el.style;
  const cfg = el.config;

  const sections: { name: string; fields: typeof def.fields }[] = [];
  for (const f of def.fields) {
    const name = f.section ?? 'Settings';
    let bucket = sections.find((x) => x.name === name);
    if (!bucket) {
      bucket = { name, fields: [] };
      sections.push(bucket);
    }
    bucket.fields.push(f);
  }

  const fontOptions = useMemo(() => {
    const base = FONT_OPTIONS.map((k) => ({ value: k, label: FONT_STACKS[k].label }));
    const imported = listStoredFonts().map((f) => ({ value: `imported:${f.name}`, label: `${f.name} · Imported` }));
    const all = [...base, ...imported];
    if (!all.some((o) => o.value === s.fontFamily)) all.push({ value: s.fontFamily, label: s.fontFamily.replace('imported:', '') });
    return all;
  }, [s.fontFamily, fontTick]);

  const onFontFile = async (file: File | null) => {
    if (!file) return;
    try {
      const font = await importFontFile(file);
      setStyle('fontFamily', `imported:${font.name}`);
      setFontTick((t) => t + 1);
      toast({ title: 'Font imported', body: `${font.name} is saved and ready to use.`, tone: 'success' });
    } catch (e) {
      toast({ title: 'Could not import font', body: (e as Error).message, tone: 'error' });
    }
  };

  const ownCycle = ownHourCycle(el);
  const cycleKey = hourCycleConfigKey(el);

  // Responsive layout controls are scoped to the shape chosen in the canvas shape bar.
  const layoutClass = state.layoutClass;
  const activeRule = el.layout?.[layoutClass];
  const geomRule = defaultRuleForGeometry(el, design.canvas);
  const rule = activeRule ?? geomRule;
  const updateRule = (patch: Partial<ElementLayoutRule>, key: string) => {
    const next: ElementLayoutRule = { ...(activeRule ?? geomRule), ...patch };
    editorStore.updateElement(
      el.id,
      (e) => ({ ...e, layout: { ...(e.layout ?? {}), [layoutClass]: next } }),
      { coalesceKey: `${el.id}:layout:${layoutClass}:${key}` }
    );
  };
  const resetRule = () => {
    editorStore.updateElement(el.id, (e) => {
      if (!e.layout) return e;
      const next = { ...e.layout };
      delete next[layoutClass];
      return { ...e, layout: Object.keys(next).length ? next : undefined };
    });
  };
  const hasLimits = [rule.minWidth, rule.maxWidth, rule.minHeight, rule.maxHeight].some((v) => v != null);
  const pinEdge = rule.pinH !== 'center' || rule.pinV !== 'middle';
  const pinRows: { h: ElementLayoutRule['pinH']; v: ElementLayoutRule['pinV']; glyph: string }[] = [
    { h: 'left', v: 'top', glyph: '↖' },
    { h: 'center', v: 'top', glyph: '↑' },
    { h: 'right', v: 'top', glyph: '↗' },
    { h: 'left', v: 'middle', glyph: '←' },
    { h: 'center', v: 'middle', glyph: '●' },
    { h: 'right', v: 'middle', glyph: '→' },
    { h: 'left', v: 'bottom', glyph: '↙' },
    { h: 'center', v: 'bottom', glyph: '↓' },
    { h: 'right', v: 'bottom', glyph: '↘' },
  ];

  return (
    <>
      <div className="ins-head">
        <div className="ins-head-glyph">{def.short}</div>
        <div className="ins-head-text">
          <div className="ins-head-title">{def.label}</div>
          <div className="ins-head-sub">{el.id} · z {Math.round(el.z)}</div>
        </div>
        <IconButton label="Duplicate element" icon="copy" size="sm" onClick={() => editorStore.duplicateSelected()} />
        <IconButton label="Delete element" icon="trash" size="sm" onClick={() => editorStore.deleteSelected()} />
      </div>
      <div className="inspector">
        {ownCycle && cycleKey ? (
          <div className="hint-box own-format-note" role="note">
            <Icon name="clock" size={15} />
            <div>
              <strong>Own time format: {hourCycleLabel(ownCycle)}.</strong> This element ignores Settings → Time → Hour cycle.{' '}
              <button type="button" className="link-btn" onClick={() => setCfg(cycleKey, 'inherit')}>
                Use app setting
              </button>
            </div>
          </div>
        ) : null}
        {/* ---------- Layout ---------- */}
        <Section title="Layout" icon="fit">
          <div className="ins-row2">
            <Field label="X"><NumberInput value={Math.round(el.position.x)} onChange={(v) => setRoot({ position: { ...el.position, x: v } }, 'x')} suffix="px" ariaLabel="X position" /></Field>
            <Field label="Y"><NumberInput value={Math.round(el.position.y)} onChange={(v) => setRoot({ position: { ...el.position, y: v } }, 'y')} suffix="px" ariaLabel="Y position" /></Field>
            <Field label="Width"><NumberInput value={Math.round(el.size.width)} min={8} onChange={(v) => setRoot({ size: { ...el.size, width: v } }, 'w')} suffix="px" ariaLabel="Width" /></Field>
            <Field label="Height"><NumberInput value={Math.round(el.size.height)} min={4} onChange={(v) => setRoot({ size: { ...el.size, height: v } }, 'h')} suffix="px" ariaLabel="Height" /></Field>
          </div>
          <Field label="Rotation">
            <Slider value={el.rotation} min={-180} max={180} step={1} suffix="°" ariaLabel="Rotation" onChange={(v) => setRoot({ rotation: v }, 'rot')} />
          </Field>
          <Field label="Opacity">
            <Slider value={Math.round(el.opacity * 100)} min={0} max={100} step={1} suffix="%" ariaLabel="Opacity" onChange={(v) => setRoot({ opacity: v / 100 }, 'opacity')} />
          </Field>
          <Field label="Align to canvas">
            <div className="ins-align-row">
              <IconButton label="Align left" icon="alignLeft" size="sm" onClick={() => editorStore.alignSelected('left')} />
              <IconButton label="Center horizontally" icon="alignCenterH" size="sm" onClick={() => editorStore.alignSelected('hcenter')} />
              <IconButton label="Align right" icon="alignRight" size="sm" onClick={() => editorStore.alignSelected('right')} />
              <IconButton label="Align top" icon="alignTop" size="sm" onClick={() => editorStore.alignSelected('top')} />
              <IconButton label="Center vertically" icon="alignCenterV" size="sm" onClick={() => editorStore.alignSelected('vcenter')} />
              <IconButton label="Align bottom" icon="alignBottom" size="sm" onClick={() => editorStore.alignSelected('bottom')} />
            </div>
          </Field>
          <div className="ins-toggle-row">
            <span>Visible in presentation</span>
            <Toggle checked={el.visible} onChange={(v) => setRoot({ visible: v }, 'visible')} label="Visible" />
          </div>
          <div className="ins-toggle-row">
            <span>Lock position on canvas</span>
            <Toggle checked={el.locked} onChange={(v) => setRoot({ locked: v }, 'locked')} label="Locked" />
          </div>

          <div className="ins-subhead">Responsive layout</div>
          <div className="ins-shape-tabs" role="group" aria-label="Rule shape">
            {ASPECT_CLASSES.map((cls) => (
              <button
                key={cls}
                type="button"
                className={`ins-shape-tab ${layoutClass === cls ? 'is-active' : ''}`}
                aria-pressed={layoutClass === cls}
                title={`Edit ${ASPECT_LABELS[cls]} layout rule`}
                onClick={() => editorStore.setLayoutClass(cls)}
              >
                {ASPECT_LABELS[cls]}
                {el.layout?.[cls] ? <span className="rule-dot" aria-label="custom rule" /> : null}
              </button>
            ))}
          </div>
          <div className="ins-toggle-row">
            <span>Hide on {ASPECT_LABELS[layoutClass].toLowerCase()}</span>
            <Toggle checked={!!rule.hide} onChange={(v) => updateRule({ hide: v }, 'hide')} label={`Hide on ${ASPECT_LABELS[layoutClass]}`} />
          </div>
          {rule.hide ? (
            <div className="ins-rule-note">This element is hidden on {ASPECT_LABELS[layoutClass].toLowerCase()} shapes.</div>
          ) : (
            <>
              <Field label="Pin">
                <div className="pin-grid" role="group" aria-label={`Pin on ${ASPECT_LABELS[layoutClass]}`}>
                  {pinRows.map((p) => {
                    const on = rule.pinH === p.h && rule.pinV === p.v;
                    return (
                      <button
                        key={`${p.v}-${p.h}`}
                        type="button"
                        className={`pin-cell ${on ? 'is-active' : ''}`}
                        aria-label={`Pin ${p.v} ${p.h}`}
                        aria-pressed={on}
                        title={`Pin ${p.v} ${p.h}`}
                        onClick={() => updateRule({ pinH: p.h, pinV: p.v }, 'pin')}
                      >
                        {p.glyph}
                      </button>
                    );
                  })}
                </div>
              </Field>
              <Field label="Scale with">
                <Segmented
                  value={rule.scaleMode}
                  onChange={(v) => updateRule({ scaleMode: v as ElementLayoutRule['scaleMode'] }, 'scaleMode')}
                  options={[{ value: 'shortest', label: 'Shortest' }, { value: 'width', label: 'Width' }, { value: 'height', label: 'Height' }]}
                  ariaLabel="Scale with"
                  full
                />
              </Field>
              <details className="ins-details" open={hasLimits || undefined}>
                <summary>Size limits</summary>
                <div className="ins-row2 ins-limits-row">
                  <Field label="Min W"><NumberInput value={rule.minWidth ?? 0} min={0} max={10000} suffix="px" ariaLabel="Minimum width" onChange={(v) => updateRule({ minWidth: v > 0 ? v : null }, 'minW')} /></Field>
                  <Field label="Max W"><NumberInput value={rule.maxWidth ?? 0} min={0} max={10000} suffix="px" ariaLabel="Maximum width" onChange={(v) => updateRule({ maxWidth: v > 0 ? v : null }, 'maxW')} /></Field>
                  <Field label="Min H"><NumberInput value={rule.minHeight ?? 0} min={0} max={10000} suffix="px" ariaLabel="Minimum height" onChange={(v) => updateRule({ minHeight: v > 0 ? v : null }, 'minH')} /></Field>
                  <Field label="Max H"><NumberInput value={rule.maxHeight ?? 0} min={0} max={10000} suffix="px" ariaLabel="Maximum height" onChange={(v) => updateRule({ maxHeight: v > 0 ? v : null }, 'maxH')} /></Field>
                </div>
              </details>
              {pinEdge ? (
                <div className="ins-toggle-row">
                  <span>Keep inside safe area</span>
                  <Toggle checked={rule.safe !== false} onChange={(v) => updateRule({ safe: v }, 'safe')} label="Keep inside safe area" />
                </div>
              ) : null}
            </>
          )}
          <div className="ins-rule-foot">
            {activeRule ? (
              <button type="button" className="link-btn" onClick={resetRule}>Use automatic fallback</button>
            ) : (
              <span className="ins-rule-note">No rule yet: scales and centers on {ASPECT_LABELS[layoutClass].toLowerCase()}.</span>
            )}
          </div>
        </Section>

        {/* ---------- Content (type-specific) ---------- */}
        {sections.map((sec) => {
          const visible = sec.fields.filter((f) => !f.when || f.when(cfg));
          if (!visible.length) return null;
          return (
            <Section key={sec.name} title={sec.name} icon="sliders">
              {visible.map((f) => (
                <Field key={f.key} label={f.label} hint={f.hint} inline={f.type === 'toggle'}>
                  <FieldControl def={f} value={cfg[f.key]} onChange={(v) => setCfg(f.key, v)} />
                </Field>
              ))}
            </Section>
          );
        })}

        {/* ---------- Typography ---------- */}
        {def.text ? (
          <Section title="Typography" icon="type" defaultOpen={false}>
            <Field label="Font">
              <div className="ins-font-row">
                <Select value={s.fontFamily} onChange={(v) => setStyle('fontFamily', v)} options={fontOptions} ariaLabel="Font family" />
                <IconButton label="Import a font file (TTF, OTF, WOFF)" icon="upload" size="sm" onClick={() => fontInput.current?.click()} />
                <input
                  ref={fontInput}
                  type="file"
                  accept=".ttf,.otf,.woff,.woff2,font/*"
                  hidden
                  onChange={(e) => {
                    void onFontFile(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
              </div>
            </Field>
            <div className="ins-row2">
              <Field label="Size">
                <NumberInput value={s.fontSize} min={6} max={1200} suffix="px" ariaLabel="Font size" onChange={(v) => setStyle('fontSize', v)} />
              </Field>
              <Field label="Weight">
                <Select
                  value={String(s.fontWeight)}
                  onChange={(v) => setStyle('fontWeight', Number(v))}
                  options={[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: String(w), label: `${w}${w === 300 ? ' Light' : w === 400 ? ' Regular' : w === 500 ? ' Medium' : w === 600 ? ' Semibold' : w === 700 ? ' Bold' : w === 800 ? ' Extra bold' : w === 900 ? ' Black' : ''}` }))}
                  ariaLabel="Font weight"
                />
              </Field>
            </div>
            <Field label="Letter spacing">
              <Slider value={s.letterSpacing} min={-0.1} max={0.6} step={0.005} suffix="em" ariaLabel="Letter spacing" onChange={(v) => setStyle('letterSpacing', v)} />
            </Field>
            <Field label="Line height">
              <Slider value={s.lineHeight} min={0.7} max={2.4} step={0.02} ariaLabel="Line height" onChange={(v) => setStyle('lineHeight', v)} />
            </Field>
            <div className="ins-row2">
              <Field label="Style">
                <Segmented value={s.fontStyle} onChange={(v) => setStyle('fontStyle', v)} options={[{ value: 'normal', label: 'Regular' }, { value: 'italic', label: 'Italic' }]} ariaLabel="Font style" full />
              </Field>
              <Field label="Case">
                <Segmented value={s.textTransform} onChange={(v) => setStyle('textTransform', v)} options={[{ value: 'none', label: 'Aa' }, { value: 'uppercase', label: 'AA' }, { value: 'lowercase', label: 'aa' }]} ariaLabel="Text case" full />
              </Field>
            </div>
            <Field label="Text align">
              <Segmented value={s.textAlign} onChange={(v) => setStyle('textAlign', v)} options={[{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }]} ariaLabel="Text align" full />
            </Field>
          </Section>
        ) : null}

        {/* ---------- Colors ---------- */}
        {def.text ? (
          <Section title="Colors" icon="palette" defaultOpen={false}>
            <Field label="Base color" hint="Inherited by parts set to Auto.">
              <ColorField value={s.color} onChange={(v) => setStyle('color', v ?? '#ffffff')} label="Base color" />
            </Field>
            <div className="ins-toggle-row">
              <span>Gradient text</span>
              <Toggle
                checked={!!s.colorGradient}
                onChange={(v) => setStyle('colorGradient', v ? defaultGradient() : null)}
                label="Gradient text"
              />
            </div>
            {s.colorGradient ? <GradientEditor value={s.colorGradient} onChange={(g) => setStyle('colorGradient', g)} /> : null}
          </Section>
        ) : null}

        {/* ---------- Fill for shapes & dividers ---------- */}
        {el.type === 'shape' || el.type === 'divider' ? (
          <Section title="Fill" icon="palette">
            <Field label="Fill color">
              <ColorField value={s.fill} onChange={(v) => setStyle('fill', v ?? '#ffffff')} label="Fill color" />
            </Field>
            <div className="ins-toggle-row">
              <span>Gradient fill</span>
              <Toggle checked={!!s.fillGradient} onChange={(v) => setStyle('fillGradient', v ? defaultGradient() : null)} label="Gradient fill" />
            </div>
            {s.fillGradient ? <GradientEditor value={s.fillGradient} onChange={(g) => setStyle('fillGradient', g)} /> : null}
          </Section>
        ) : null}

        {/* ---------- Background ---------- */}
        <Section title={def.text ? 'Element background' : 'Card background'} icon="grid" defaultOpen={false}>
          <div className="ins-toggle-row">
            <span>Enable background box</span>
            <Toggle checked={s.background.enabled} onChange={(v) => setStyle('background.enabled', v)} label="Background box" />
          </div>
          {s.background.enabled ? (
            <>
              <Field label="Fill color">
                <ColorField value={s.background.color} onChange={(v) => setStyle('background.color', v ?? '#ffffff')} label="Box fill" />
              </Field>
              <div className="ins-toggle-row">
                <span>Gradient fill</span>
                <Toggle checked={!!s.background.gradient} onChange={(v) => setStyle('background.gradient', v ? defaultGradient() : null)} label="Box gradient" />
              </div>
              {s.background.gradient ? <GradientEditor value={s.background.gradient} onChange={(g) => setStyle('background.gradient', g)} /> : null}
              <div className="ins-row2">
                <Field label="Corner radius"><NumberInput value={s.background.borderRadius} min={0} max={400} suffix="px" ariaLabel="Box corner radius" onChange={(v) => setStyle('background.borderRadius', v)} /></Field>
                <Field label="Padding X"><NumberInput value={s.background.paddingX} min={0} max={400} suffix="px" ariaLabel="Padding horizontal" onChange={(v) => setStyle('background.paddingX', v)} /></Field>
                <Field label="Padding Y"><NumberInput value={s.background.paddingY} min={0} max={400} suffix="px" ariaLabel="Padding vertical" onChange={(v) => setStyle('background.paddingY', v)} /></Field>
              </div>
            </>
          ) : null}
        </Section>

        {/* ---------- Border ---------- */}
        <Section title="Borders" icon="grid" defaultOpen={false}>
          <div className="ins-toggle-row">
            <span>Enable border</span>
            <Toggle checked={s.border.enabled} onChange={(v) => setStyle('border.enabled', v)} label="Border" />
          </div>
          {s.border.enabled ? (
            <>
              <div className="ins-row2">
                <Field label="Width"><NumberInput value={s.border.width} min={0} max={40} suffix="px" ariaLabel="Border width" onChange={(v) => setStyle('border.width', v)} /></Field>
                <Field label="Radius"><NumberInput value={s.border.radius} min={0} max={400} suffix="px" ariaLabel="Border radius" onChange={(v) => setStyle('border.radius', v)} /></Field>
              </div>
              <Field label="Color"><ColorField value={s.border.color} onChange={(v) => setStyle('border.color', v ?? '#ffffff')} label="Border color" /></Field>
            </>
          ) : null}
        </Section>

        {/* ---------- Shadows & glow ---------- */}
        <Section title="Shadows & glow" icon="sparkles" defaultOpen={false}>
          <div className="ins-toggle-row">
            <span>Text / element shadow</span>
            <Toggle checked={s.shadow.enabled} onChange={(v) => setStyle('shadow.enabled', v)} label="Shadow" />
          </div>
          {s.shadow.enabled ? (
            <>
              <div className="ins-row2">
                <Field label="Offset X"><NumberInput value={s.shadow.x} min={-200} max={200} suffix="px" ariaLabel="Shadow X" onChange={(v) => setStyle('shadow.x', v)} /></Field>
                <Field label="Offset Y"><NumberInput value={s.shadow.y} min={-200} max={200} suffix="px" ariaLabel="Shadow Y" onChange={(v) => setStyle('shadow.y', v)} /></Field>
              </div>
              <Field label="Blur"><Slider value={s.shadow.blur} min={0} max={160} step={1} suffix="px" ariaLabel="Shadow blur" onChange={(v) => setStyle('shadow.blur', v)} /></Field>
              <Field label="Color"><ColorField value={s.shadow.color} onChange={(v) => setStyle('shadow.color', v ?? '#000000')} label="Shadow color" /></Field>
            </>
          ) : null}
          <div className="ins-toggle-row" style={{ marginTop: 4 }}>
            <span>Glow</span>
            <Toggle checked={s.glow.enabled} onChange={(v) => setStyle('glow.enabled', v)} label="Glow" />
          </div>
          {s.glow.enabled ? (
            <>
              <Field label="Glow color"><ColorField value={s.glow.color} onChange={(v) => setStyle('glow.color', v ?? '#ffb86b')} label="Glow color" /></Field>
              <Field label="Glow size"><Slider value={s.glow.blur} min={0} max={120} step={1} suffix="px" ariaLabel="Glow blur" onChange={(v) => setStyle('glow.blur', v)} /></Field>
              <Field label="Glow intensity"><Slider value={s.glow.intensity} min={0} max={2} step={0.05} ariaLabel="Glow intensity" onChange={(v) => setStyle('glow.intensity', v)} /></Field>
            </>
          ) : null}
          <div className="ins-toggle-row" style={{ marginTop: 4 }}>
            <span>Text outline</span>
            <Toggle checked={s.outline.enabled} onChange={(v) => setStyle('outline.enabled', v)} label="Outline" />
          </div>
          {s.outline.enabled ? (
            <div className="ins-row2">
              <Field label="Outline width"><NumberInput value={s.outline.width} min={0} max={16} suffix="px" ariaLabel="Outline width" onChange={(v) => setStyle('outline.width', v)} /></Field>
              <Field label="Outline color"><ColorField value={s.outline.color} onChange={(v) => setStyle('outline.color', v ?? '#000000')} label="Outline color" /></Field>
            </div>
          ) : null}
        </Section>

        {/* ---------- Effects ---------- */}
        <Section title="Effects" icon="sparkles" defaultOpen={false}>
          <Field label="Blur" hint="Softens the element. Use sparingly for a dreamy look.">
            <Slider value={s.blur} min={0} max={24} step={0.5} suffix="px" ariaLabel="Element blur" onChange={(v) => setStyle('blur', v)} />
          </Field>
          <Field label="Post effect" hint="Stylised treatment rendered around the element.">
            <Select
              value={s.effects?.preset ?? 'none'}
              onChange={(v) => setStyle('effects.preset', v)}
              options={[
                { value: 'none', label: 'None' },
                { value: 'chromatic', label: 'Chromatic aberration' },
                { value: 'glitch', label: 'Glitch' },
                { value: 'vhs', label: 'VHS' },
                { value: 'bloom', label: 'Bloom' },
                { value: 'pixel', label: 'Pixelate' },
              ]}
              ariaLabel="Post effect"
            />
          </Field>
          {(s.effects?.preset ?? 'none') !== 'none' ? (
            <Field label="Effect intensity">
              <Slider value={s.effects?.intensity ?? 0.6} min={0} max={1} step={0.05} ariaLabel="Effect intensity" onChange={(v) => setStyle('effects.intensity', v)} />
            </Field>
          ) : null}
        </Section>

        {/* ---------- Animation ---------- */}
        <Section title="Animation" icon="play" defaultOpen={false}>
          <Field label="Entrance / loop">
            <Select
              value={el.animation.type}
              onChange={(v) => {
                const type = v as DesignElement['animation']['type'];
                const looping = type === 'rotate' || type === 'pulse' || type === 'float' || type === 'breathe';
                // Loop only by default for the four looping types; entrance animations play once.
                setRoot({ animation: { ...el.animation, type, loop: looping } }, 'anim-type');
              }}
              options={[
                { value: 'none', label: 'None' },
                { value: 'fade', label: 'Fade in' },
                { value: 'slide', label: 'Slide in' },
                { value: 'scale', label: 'Scale in' },
                { value: 'rotate', label: 'Rotate (loop)' },
                { value: 'pulse', label: 'Pulse' },
                { value: 'float', label: 'Float' },
                { value: 'breathe', label: 'Breathe' },
                { value: 'blur-in', label: 'Blur in' },
                { value: 'flip-x', label: 'Flip X' },
                { value: 'flip-y', label: 'Flip Y' },
                { value: 'wipe', label: 'Wipe' },
                { value: 'reveal', label: 'Reveal' },
                { value: 'spring', label: 'Spring' },
                { value: 'zoom', label: 'Zoom' },
                { value: 'glitch', label: 'Glitch' },
              ]}
              ariaLabel="Animation type"
            />
          </Field>
          {el.animation.type !== 'none' ? (
            <>
              <div className="ins-row2">
                <Field label="Duration"><NumberInput value={el.animation.duration} min={100} max={30000} step={50} suffix="ms" ariaLabel="Animation duration" onChange={(v) => setRoot({ animation: { ...el.animation, duration: v } }, 'anim-dur')} /></Field>
                <Field label="Delay"><NumberInput value={el.animation.delay} min={0} max={10000} step={50} suffix="ms" ariaLabel="Animation delay" onChange={(v) => setRoot({ animation: { ...el.animation, delay: v } }, 'anim-delay')} /></Field>
              </div>
              <Field label="Easing">
                <Select
                  value={el.animation.easing}
                  onChange={(v) => setRoot({ animation: { ...el.animation, easing: v } }, 'anim-ease')}
                  options={[
                    { value: 'ease', label: 'Ease' },
                    { value: 'ease-out', label: 'Ease out' },
                    { value: 'ease-in-out', label: 'Ease in-out' },
                    { value: 'linear', label: 'Linear' },
                    { value: 'spring', label: 'Spring' },
                    { value: 'back', label: 'Back (overshoot)' },
                    { value: 'cubic-bezier(0.22, 1, 0.36, 1)', label: 'Smooth out (expo)' },
                    { value: 'cubic-bezier(0.34, 1.56, 0.64, 1)', label: 'Overshoot' },
                  ]}
                  ariaLabel="Animation easing"
                />
              </Field>
              {el.animation.type === 'slide' ? (
                <Field label="Direction">
                  <Segmented value={el.animation.direction} onChange={(v) => setRoot({ animation: { ...el.animation, direction: v as DesignElement['animation']['direction'] } }, 'anim-dir')} options={[{ value: 'up', label: 'Up' }, { value: 'down', label: 'Down' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]} ariaLabel="Slide direction" full />
                </Field>
              ) : null}
              {el.animation.type === 'slide' || el.animation.type === 'float' ? (
                <Field label="Distance"><Slider value={el.animation.intensity} min={0} max={160} step={2} suffix="px" ariaLabel="Animation distance" onChange={(v) => setRoot({ animation: { ...el.animation, intensity: v } }, 'anim-int')} /></Field>
              ) : null}
              <div className="ins-toggle-row">
                <span>Loop forever</span>
                <Toggle checked={el.animation.loop} onChange={(v) => setRoot({ animation: { ...el.animation, loop: v } }, 'anim-loop')} label="Loop animation" />
              </div>
            </>
          ) : null}
          <Button size="sm" variant="ghost" icon="reset" onClick={() => editorStore.replayAnimations()}>Replay animations</Button>
        </Section>

        {/* ---------- Advanced ---------- */}
        <Section title="Advanced" icon="settings" defaultOpen={false}>
          <div className="ins-row2">
            <Field label="Layer order (z)"><NumberInput value={Math.round(el.z)} min={-100} max={9999} ariaLabel="Layer order" onChange={(v) => setRoot({ z: Math.round(v) }, 'z')} /></Field>
            <Field label="Element ID"><TextInput value={el.id} onChange={() => undefined} ariaLabel="Element ID" /></Field>
          </div>
          <div className="ins-tip"><Icon name="warning" size={13} /> IDs are fixed so saved designs and presets stay compatible.</div>
        </Section>
      </div>
    </>
  );
}

/* ============================== Multi selection ============================== */

function MultiInspector({ count }: { count: number }) {
  return (
    <>
      <div className="ins-head">
        <div className="ins-head-glyph">×{count}</div>
        <div className="ins-head-text">
          <div className="ins-head-title">{count} elements selected</div>
          <div className="ins-head-sub">Align and distribute</div>
        </div>
      </div>
      <div className="inspector">
        <Section title="Align" icon="fit">
          <div className="ins-align-row">
            <IconButton label="Align left" icon="alignLeft" size="sm" onClick={() => editorStore.alignSelected('left')} />
            <IconButton label="Center horizontally" icon="alignCenterH" size="sm" onClick={() => editorStore.alignSelected('hcenter')} />
            <IconButton label="Align right" icon="alignRight" size="sm" onClick={() => editorStore.alignSelected('right')} />
            <IconButton label="Align top" icon="alignTop" size="sm" onClick={() => editorStore.alignSelected('top')} />
            <IconButton label="Center vertically" icon="alignCenterV" size="sm" onClick={() => editorStore.alignSelected('vcenter')} />
            <IconButton label="Align bottom" icon="alignBottom" size="sm" onClick={() => editorStore.alignSelected('bottom')} />
          </div>
          <div className="ins-row2">
            <Button size="sm" icon="alignCenterH" onClick={() => editorStore.distributeSelected('h')}>Distribute H</Button>
            <Button size="sm" icon="alignCenterV" onClick={() => editorStore.distributeSelected('v')}>Distribute V</Button>
          </div>
          <Button size="sm" variant="ghost" icon="copy" onClick={() => editorStore.duplicateSelected()}>Duplicate selection</Button>
          <Button size="sm" variant="danger" icon="trash" onClick={() => editorStore.deleteSelected()}>Delete selection</Button>
        </Section>
        <div className="ins-empty-note">Select one element to edit its properties. Drag on the canvas to move the selection, or use the arrow keys.</div>
      </div>
    </>
  );
}

/* ============================== Design (no selection) ============================== */

const CANVAS_PRESETS = [
  { value: '1920x1080', label: '1920 × 1080 · Full HD' },
  { value: '2560x1440', label: '2560 × 1440 · QHD' },
  { value: '3840x2160', label: '3840 × 2160 · 4K' },
  { value: '1280x720', label: '1280 × 720 · HD' },
  { value: '2160x3840', label: '2160 × 3840 · Portrait 4K' },
  { value: '1080x1920', label: '1080 × 1920 · Portrait' },
  { value: '1024x768', label: '1024 × 768 · 4:3' },
];

function DesignInspector({ design }: { design: Design }) {
  const [imgTick, setImgTick] = useState(0);
  const imgInput = useRef<HTMLInputElement>(null);
  const vidInput = useRef<HTMLInputElement>(null);
  const vidImportGen = useRef(0);
  const [videoBusy, setVideoBusy] = useState(false);
  const bg = design.canvas.background;
  const videoResolved = useVideoAsset(bg.type === 'video' ? bg.video.src : '');
  const videoState = videoDisplayState(bg.video, { asset: videoResolved });
  const setBg = (patch: Partial<Design['canvas']['background']>, key: string) => editorStore.setBackground(patch, { coalesceKey: `bg:${key}` });
  const setImg = (patch: Partial<Design['canvas']['background']['image']>, key: string) => setBg({ image: { ...bg.image, ...patch } }, `img:${key}`);
  const setVid = (patch: Partial<Design['canvas']['background']['video']>, key: string) => setBg({ video: { ...bg.video, ...patch } }, `vid:${key}`);
  const setAnim = (patch: Partial<Design['canvas']['background']['animated']>, key: string) => setBg({ animated: { ...bg.animated, ...patch } }, `anim:${key}`);
  const setShader = (patch: Partial<Design['canvas']['background']['shader']>, key: string) => setBg({ shader: { ...bg.shader, ...patch } }, `shader:${key}`);
  const [glslDraft, setGlslDraft] = useState<string | null>(null);
  const [glslError, setGlslError] = useState('');
  const shaderDefs = listShaders();
  const pluginShaders = shaderDefs.filter((s) => s.source === 'plugin');
  const shaderValue = bg.shader.preset === 'custom' ? (bg.shader.pluginShaderId ? `plugin:${bg.shader.pluginShaderId}` : 'custom') : bg.shader.preset;
  const missingPlugin = bg.shader.preset === 'custom' && bg.shader.pluginShaderId && !pluginShaders.some((s) => s.id === bg.shader.pluginShaderId);
  const currentSize = `${design.canvas.width}x${design.canvas.height}`;
  const layoutClass = editorStore.state.layoutClass;
  const safeInsets = safeAreaForClass(layoutClass, design.canvas.safeAreas);
  const setSafeInset = (patch: Partial<{ x: number; y: number }>, key: string) => {
    const next = { ...safeInsets, ...patch };
    editorStore.updateCanvas({ safeAreas: { ...(design.canvas.safeAreas ?? {}), [layoutClass]: next } }, { coalesceKey: `safe:${layoutClass}:${key}` });
  };

  const onImageFile = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await importImageFile(file);
      setImg({ src: dataUrl, assetId: undefined }, 'src');
      setImgTick((t) => t + 1);
      toast({ title: 'Image added', body: 'Stored inside this design. Exports carry it along.', tone: 'success' });
    } catch (e) {
      toast({ title: 'Could not add image', body: (e as Error).message, tone: 'error' });
    }
  };

  /** Remove saved videos that no current design, draft or history version references. */
  const cleanupVideos = () => {
    const refs = new Set<string>();
    // The helper includes saved variant backgrounds; never delete files those variants use.
    collectDesignVideoAssetIds(editorStore.state.design, refs);
    appStore.state.designs.forEach((d) => collectDesignVideoAssetIds(d, refs));
    appStore.state.history.forEach((h) => collectDesignVideoAssetIds(h.design, refs));
    void cleanupUnusedVideoAssets(refs);
  };

  const onVideoFile = async (file: File | null) => {
    if (!file) return;
    // Remember which design and import request started this, so a late result never
    // attaches to another design or overwrites a source the user picked since.
    const targetId = design.id;
    const targetSource = editorStore.state.sourceId;
    const gen = ++vidImportGen.current;
    setVideoBusy(true);
    try {
      const imported = await importVideoFile(file);
      const cur = editorStore.state.design;
      if (vidImportGen.current !== gen || !cur || cur.id !== targetId || editorStore.state.sourceId !== targetSource) {
        cleanupVideos();
        return;
      }
      const patch: Partial<Design['canvas']['background']['video']> = {
        source: 'file',
        src: imported.src,
        assetId: imported.assetId,
        name: imported.name,
        poster: imported.poster,
        stillWhenReducedMotion: cur.canvas.background.video.stillWhenReducedMotion !== false,
      };
      // Merge into the current video settings so concurrent edits (fit, speed, opacity) survive.
      editorStore.update((d) => ({
        ...d,
        canvas: { ...d.canvas, background: { ...d.canvas.background, video: { ...d.canvas.background.video, ...patch } } },
      }), { coalesceKey: 'bg:vid:src' });
      toast({ title: 'Video added', body: 'Saved in the app data folder. The design keeps a reference and a poster frame.', tone: 'success' });
    } catch (e) {
      toast({ title: 'Could not add video', body: (e as Error).message, tone: 'error' });
    } finally {
      if (vidImportGen.current === gen) setVideoBusy(false);
    }
  };

  const setVideoSource = (source: 'url' | 'file') => {
    if (source === bg.video.source) return;
    vidImportGen.current += 1;
    setVideoBusy(false);
    const clearSrc = source === 'url' ? bg.video.src.startsWith('asset://') : !bg.video.src.startsWith('asset://');
    setVid(clearSrc ? { source, src: '', assetId: undefined, name: undefined, poster: undefined } : { source }, 'src');
    if (clearSrc) cleanupVideos();
  };

  const removeVideo = () => {
    vidImportGen.current += 1;
    setVideoBusy(false);
    setVid({ src: '', assetId: undefined, name: undefined, poster: undefined }, 'src');
    cleanupVideos();
  };

  return (
    <>
      <div className="ins-head">
        <div className="ins-head-glyph"><Icon name="grid" size={14} /></div>
        <div className="ins-head-text">
          <div className="ins-head-title">Canvas & background</div>
          <div className="ins-head-sub">{design.canvas.width} × {design.canvas.height} · nothing selected</div>
        </div>
      </div>
      <div className="inspector">
        <Section title="Design" icon="edit">
          <Field label="Design name">
            <TextInput value={design.name} onChange={(v) => editorStore.setName(v.slice(0, 80))} ariaLabel="Design name" maxLength={80} />
          </Field>
          <Field label="Canvas size">
            <Select
              value={CANVAS_PRESETS.some((p) => p.value === currentSize) ? currentSize : 'custom'}
              onChange={(v) => {
                if (v === 'custom') return;
                const [w, h] = v.split('x').map(Number);
                const sx = w / design.canvas.width;
                const sy = h / design.canvas.height;
                editorStore.update((d) => ({
                  ...d,
                  canvas: { ...d.canvas, width: w, height: h },
                  elements: d.elements.map((e) => ({ ...e, position: { x: Math.round(e.position.x * sx), y: Math.round(e.position.y * sy) } })),
                }));
              }}
              options={[...CANVAS_PRESETS, ...(CANVAS_PRESETS.some((p) => p.value === currentSize) ? [] : [{ value: 'custom', label: `Custom · ${design.canvas.width} × ${design.canvas.height}` }])]}
              ariaLabel="Canvas size"
            />
          </Field>
          <Field label="Accent color" hint="Tints the design's accent colors: text, glow, outlines and highlights.">
            <ColorField value={design.theme.accent} onChange={(v) => editorStore.update((d) => applyAccentChange(d, d.theme.accent, normalizeHex(v) ?? d.theme.accent), { coalesceKey: 'accent' })} label="Accent color" /></Field>
        </Section>

        <Section title="Safe area" icon="fit" defaultOpen={false}>
          <div className="ins-shape-tabs" role="group" aria-label="Safe area shape">
            {ASPECT_CLASSES.map((cls) => (
              <button
                key={cls}
                type="button"
                className={`ins-shape-tab ${layoutClass === cls ? 'is-active' : ''}`}
                aria-pressed={layoutClass === cls}
                onClick={() => editorStore.setLayoutClass(cls)}
              >
                {ASPECT_LABELS[cls]}
              </button>
            ))}
          </div>
          <div className="ins-row2">
            <Field label="Side inset"><NumberInput value={Math.round(safeInsets.x * 1000) / 10} min={0} max={25} suffix="%" ariaLabel="Safe area side inset" onChange={(v) => setSafeInset({ x: Math.min(25, Math.max(0, v)) / 100 }, 'x')} /></Field>
            <Field label="Top/bottom inset"><NumberInput value={Math.round(safeInsets.y * 1000) / 10} min={0} max={25} suffix="%" ariaLabel="Safe area top and bottom inset" onChange={(v) => setSafeInset({ y: Math.min(25, Math.max(0, v)) / 100 }, 'y')} /></Field>
          </div>
          <div className="ins-tip"><Icon name="eye" size={13} /> The guide shows in Studio only, never in Clock Mode or the screensaver.</div>
        </Section>

        <Section title="Background" icon="image">
          <Field label="Background type">
            <Select
              value={bg.type}
              onChange={(v) => setBg({ type: v as Design['canvas']['background']['type'] }, 'type')}
              options={[{ value: 'solid', label: 'Solid color' }, { value: 'gradient', label: 'Gradient' }, { value: 'image', label: 'Image' }, { value: 'video', label: 'Video' }, { value: 'animated', label: 'Animated' }, { value: 'shader', label: 'Shader (WebGL)' }]}
              ariaLabel="Background type"
            />
          </Field>
          {bg.type === 'solid' ? (
            <Field label="Color"><ColorField value={bg.color} onChange={(v) => setBg({ color: v ?? '#000000' }, 'color')} label="Background color" /></Field>
          ) : null}
          {bg.type === 'gradient' ? <GradientEditor value={bg.gradient} onChange={(g) => setBg({ gradient: g }, 'gradient')} /> : null}
          {bg.type === 'image' ? (
            <>
              <div className="ins-inline">
                <Button size="sm" icon="image" onClick={() => imgInput.current?.click()}>{bg.image.src ? 'Replace image' : 'Choose image…'}</Button>
                {bg.image.src ? <Button size="sm" variant="ghost" icon="close" onClick={() => setImg({ src: '' }, 'src')}>Remove</Button> : null}
                <input ref={imgInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={(e) => { void onImageFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
              </div>
              {void imgTick}
              <Field label="Fit">
                <Segmented value={bg.image.fit} onChange={(v) => setImg({ fit: v as Design['canvas']['background']['image']['fit'] }, 'fit')} options={[{ value: 'cover', label: 'Cover' }, { value: 'contain', label: 'Contain' }, { value: 'fill', label: 'Stretch' }, { value: 'none', label: 'Original' }]} ariaLabel="Image fit" full />
              </Field>
              <Field label="Position (CSS)"><TextInput value={bg.image.position} onChange={(v) => setImg({ position: v }, 'pos')} placeholder="50% 50%" ariaLabel="Image position" /></Field>
              <Field label="Blur"><Slider value={bg.image.blur} min={0} max={40} step={0.5} suffix="px" ariaLabel="Image blur" onChange={(v) => setImg({ blur: v }, 'blur')} /></Field>
              <div className="ins-row2">
                <Field label="Brightness"><Slider value={bg.image.brightness} min={0.1} max={2} step={0.02} ariaLabel="Image brightness" onChange={(v) => setImg({ brightness: v }, 'b')} /></Field>
                <Field label="Contrast"><Slider value={bg.image.contrast} min={0.1} max={2} step={0.02} ariaLabel="Image contrast" onChange={(v) => setImg({ contrast: v }, 'c')} /></Field>
                <Field label="Saturation"><Slider value={bg.image.saturation} min={0} max={2} step={0.02} ariaLabel="Image saturation" onChange={(v) => setImg({ saturation: v }, 's')} /></Field>
                <Field label="Opacity"><Slider value={bg.image.opacity} min={0} max={1} step={0.02} ariaLabel="Image opacity" onChange={(v) => setImg({ opacity: v }, 'o')} /></Field>
              </div>
              <div className="ins-tip"><Icon name="warning" size={13} /> Large photos are resized to 2560 px and stored inside the design.</div>
            </>
          ) : null}
          {bg.type === 'video' ? (
            <>
              <Field label="Source">
                <Segmented
                  value={bg.video.source === 'file' ? 'file' : 'url'}
                  onChange={(v) => setVideoSource(v as 'url' | 'file')}
                  options={[{ value: 'file', label: 'Video file' }, { value: 'url', label: 'Video URL' }]}
                  ariaLabel="Video source"
                  full
                />
              </Field>
              {bg.video.source === 'file' ? (
                <>
                  <div className="ins-inline">
                    <Button size="sm" icon="upload" disabled={videoBusy} onClick={() => vidInput.current?.click()}>
                      {videoBusy ? 'Preparing…' : bg.video.src ? 'Replace video…' : 'Choose video…'}
                    </Button>
                    {bg.video.src ? <Button size="sm" variant="ghost" icon="close" onClick={removeVideo}>Remove</Button> : null}
                    <input
                      ref={vidInput}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                      hidden
                      onChange={(e) => {
                        void onVideoFile(e.target.files?.[0] ?? null);
                        e.target.value = '';
                      }}
                    />
                  </div>
                  {bg.video.poster && videoState.kind !== 'missing' && videoState.kind !== 'unreadable' ? (
                    <div className="video-poster-preview">
                      <img src={bg.video.poster} alt="First-frame preview of the chosen video" />
                    </div>
                  ) : null}
                  {bg.video.name ? (
                    <div className="ins-tip"><Icon name="play" size={13} /> {bg.video.name} · stored outside the design in the app data folder.</div>
                  ) : null}
                  {videoState.kind === 'missing' || videoState.kind === 'unreadable' ? (
                    <div className="ins-error" role="alert">
                      <Icon name="warning" size={13} />
                      <span>{videoState.message}</span>
                    </div>
                  ) : null}
                  <div className="ins-toggle-row">
                    <span>Still frame when motion is reduced</span>
                    <Toggle checked={bg.video.stillWhenReducedMotion !== false} onChange={(v) => setVid({ stillWhenReducedMotion: v }, 'still')} label="Still frame with reduced motion" />
                  </div>
                </>
              ) : (
                <>
                  <Field label="Video URL" hint="Direct https link to an MP4 or WebM file. It plays muted, loops, and pauses when the tab is hidden.">
                    <TextInput value={bg.video.src.startsWith('data:') ? '' : bg.video.src} onChange={(v) => setVid({ source: 'url', src: v }, 'src')} placeholder="https://…/ambient.mp4" ariaLabel="Video URL" />
                  </Field>
                  {videoState.kind === 'unreadable' ? (
                    <div className="ins-error" role="alert">
                      <Icon name="warning" size={13} />
                      <span>{videoState.message}</span>
                    </div>
                  ) : null}
                </>
              )}
              <div className="ins-row2">
                <Field label="Fit"><Segmented value={bg.video.fit} onChange={(v) => setVid({ fit: v as 'cover' | 'contain' }, 'fit')} options={[{ value: 'cover', label: 'Cover' }, { value: 'contain', label: 'Contain' }]} ariaLabel="Video fit" full /></Field>
                <Field label="Playback speed"><Slider value={bg.video.speed} min={0.25} max={2} step={0.05} suffix="×" ariaLabel="Video speed" onChange={(v) => setVid({ speed: v }, 'speed')} /></Field>
              </div>
              <div className="ins-row2">
                <Field label="Start at"><NumberInput value={bg.video.start} min={0} max={3600} suffix="s" ariaLabel="Video start time" onChange={(v) => setVid({ start: v }, 'start')} /></Field>
                <Field label="Opacity"><Slider value={bg.video.opacity} min={0} max={1} step={0.02} ariaLabel="Video opacity" onChange={(v) => setVid({ opacity: v }, 'o')} /></Field>
              </div>
              <div className="ins-toggle-row"><span>Loop</span><Toggle checked={bg.video.loop} onChange={(v) => setVid({ loop: v }, 'loop')} label="Loop video" /></div>
              <div className="ins-toggle-row"><span>Muted</span><Toggle checked={bg.video.muted} onChange={(v) => setVid({ muted: v }, 'muted')} label="Mute video" /></div>
            </>
          ) : null}
          {bg.type === 'animated' ? (
            <>
              <Field label="Style">
                <Select value={bg.animated.kind} onChange={(v) => setAnim({ kind: v as Design['canvas']['background']['animated']['kind'] }, 'kind')} options={[{ value: 'aurora', label: 'Aurora' }, { value: 'mesh', label: 'Mesh' }, { value: 'pulse', label: 'Pulse' }, { value: 'waves', label: 'Waves' }, { value: 'stars', label: 'Stars' }, { value: 'grid', label: 'Moving grid' }]} ariaLabel="Animated background style" />
              </Field>
              <Field label="Speed"><Slider value={bg.animated.speed} min={0.1} max={3} step={0.05} suffix="×" ariaLabel="Animation speed" onChange={(v) => setAnim({ speed: v }, 'speed')} /></Field>
              <div className="ins-row3">
                <Field label="Color 1"><ColorField value={bg.animated.color1} onChange={(v) => setAnim({ color1: v ?? '#2a1a6b' }, 'c1')} label="Color 1" /></Field>
                <Field label="Color 2"><ColorField value={bg.animated.color2} onChange={(v) => setAnim({ color2: v ?? '#0e5e6f' }, 'c2')} label="Color 2" /></Field>
                <Field label="Color 3"><ColorField value={bg.animated.color3} onChange={(v) => setAnim({ color3: v ?? '#b83280' }, 'c3')} label="Color 3" /></Field>
              </div>
            </>
          ) : null}
          {bg.type === 'shader' ? (
            <>
              <Field label="Shader" hint="Built-in shaders, shaders from installed plugins, or your own fragment body.">
                <Select
                  value={shaderValue}
                  onChange={(v) => {
                    setGlslDraft(null);
                    setGlslError('');
                    if (v.startsWith('plugin:')) {
                      setShader({ preset: 'custom', pluginShaderId: v.slice('plugin:'.length) }, 'preset');
                    } else {
                      setShader({ preset: v as Design['canvas']['background']['shader']['preset'], pluginShaderId: undefined }, 'preset');
                    }
                  }}
                  options={[
                    { value: 'aurora', label: 'Aurora' },
                    { value: 'plasma', label: 'Plasma' },
                    { value: 'waves', label: 'Waves' },
                    { value: 'ripple', label: 'Ripple' },
                    { value: 'nebula', label: 'Nebula' },
                    ...pluginShaders.map((s) => ({ value: `plugin:${s.id}`, label: `${s.name} · Plugin` })),
                    ...(missingPlugin ? [{ value: `plugin:${bg.shader.pluginShaderId}`, label: `Missing plugin shader · ${bg.shader.pluginShaderId}` }] : []),
                    { value: 'custom', label: 'Custom GLSL' },
                  ]}
                  ariaLabel="Shader preset"
                />
              </Field>
              <div className="ins-row2">
                <Field label="Speed"><Slider value={bg.shader.speed} min={0.05} max={5} step={0.05} suffix="×" ariaLabel="Shader speed" onChange={(v) => setShader({ speed: v }, 'speed')} /></Field>
                <Field label="Intensity"><Slider value={bg.shader.intensity} min={0} max={2} step={0.05} ariaLabel="Shader intensity" onChange={(v) => setShader({ intensity: v }, 'intensity')} /></Field>
              </div>
              <div className="ins-row3">
                <Field label="Color 1"><ColorField value={bg.shader.color1} onChange={(v) => setShader({ color1: v ?? '#2a1a6b' }, 'c1')} label="Shader color 1" /></Field>
                <Field label="Color 2"><ColorField value={bg.shader.color2} onChange={(v) => setShader({ color2: v ?? '#0e5e6f' }, 'c2')} label="Shader color 2" /></Field>
                <Field label="Color 3"><ColorField value={bg.shader.color3} onChange={(v) => setShader({ color3: v ?? '#b83280' }, 'c3')} label="Shader color 3" /></Field>
              </div>
              {bg.shader.preset === 'custom' && !bg.shader.pluginShaderId ? (
                <>
                  <Field label="GLSL fragment body" hint="Fragment shader body with void main() and gl_FragColor. No loops, textures or preprocessor lines. Validated when saved.">
                    <TextArea
                      value={glslDraft ?? bg.shader.glsl ?? ''}
                      onChange={(v) => { setGlslDraft(v); setGlslError(''); }}
                      rows={6}
                      maxLength={6000}
                      placeholder="void main() { gl_FragColor = vec4(0.1, 0.2, 0.4, 1.0); }"
                      ariaLabel="GLSL fragment body"
                    />
                  </Field>
                  <div className="ins-inline">
                    <Button
                      size="sm"
                      variant="default"
                      icon="check"
                      onClick={() => {
                        const raw = glslDraft ?? bg.shader.glsl ?? '';
                        const clean = sanitizeShaderGlsl(raw);
                        if (!clean) {
                          setGlslError('This shader is not valid. Keep void main() and gl_FragColor, and remove loops, textures and # lines.');
                          return;
                        }
                        setGlslError('');
                        setGlslDraft(null);
                        setShader({ glsl: clean, pluginShaderId: undefined }, 'glsl');
                        toast({ title: 'Shader saved', body: 'The custom shader is now on the canvas.', tone: 'success' });
                      }}
                    >
                      Apply shader
                    </Button>
                    {glslDraft !== null ? (
                      <Button size="sm" variant="ghost" icon="close" onClick={() => { setGlslDraft(null); setGlslError(''); }}>Discard edit</Button>
                    ) : null}
                  </div>
                  {glslError ? <div className="ins-tip is-error" role="alert"><Icon name="warning" size={13} /> {glslError}</div> : null}
                </>
              ) : null}
              {missingPlugin ? <div className="ins-tip"><Icon name="warning" size={13} /> The plugin shader is not installed. Install the plugin in the Marketplace or pick another shader.</div> : null}
            </>
          ) : null}
        </Section>

        <VariantsManager design={design} />

        <Section title="Atmosphere" icon="sparkles" defaultOpen={false}>
          <div className="ins-toggle-row">
            <span>Color overlay</span>
            <Toggle checked={bg.overlay.enabled} onChange={(v) => setBg({ overlay: { ...bg.overlay, enabled: v } }, 'ov-on')} label="Overlay" />
          </div>
          {bg.overlay.enabled ? (
            <>
              <Field label="Overlay color"><ColorField value={bg.overlay.color} onChange={(v) => setBg({ overlay: { ...bg.overlay, color: v ?? '#000000' } }, 'ov-c')} label="Overlay color" /></Field>
              <Field label="Overlay opacity"><Slider value={bg.overlay.opacity} min={0} max={1} step={0.02} ariaLabel="Overlay opacity" onChange={(v) => setBg({ overlay: { ...bg.overlay, opacity: v } }, 'ov-o')} /></Field>
            </>
          ) : null}
          <Field label="Vignette"><Slider value={bg.vignette} min={0} max={1} step={0.02} ariaLabel="Vignette" onChange={(v) => setBg({ vignette: v }, 'vig')} /></Field>
          <Field label="Film grain"><Slider value={bg.noise} min={0} max={0.6} step={0.02} ariaLabel="Film grain" onChange={(v) => setBg({ noise: v }, 'noise')} /></Field>
          <Field label="Scanlines"><Slider value={bg.scanlines} min={0} max={1} step={0.02} ariaLabel="Scanlines" onChange={(v) => setBg({ scanlines: v }, 'scan')} /></Field>
        </Section>

        <div className="ins-empty-note">
          Tip: click any element on the canvas to edit its content, typography, colors, effects and animation. With nothing selected, the canvas looks exactly like the fullscreen clock.
        </div>
      </div>
    </>
  );
}

/* ============================== Variants manager ============================== */

const TRANSITION_OPTIONS: { value: TransitionType; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'crossfade', label: 'Crossfade' },
  { value: 'slide', label: 'Slide' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'blur', label: 'Blur' },
  { value: 'wipe', label: 'Wipe' },
  { value: 'flip', label: 'Flip' },
  { value: 'glitch', label: 'Glitch' },
];

const TRANSITION_EASINGS = [
  { value: 'ease', label: 'Ease' },
  { value: 'ease-in-out', label: 'Ease in-out' },
  { value: 'ease-out', label: 'Ease out' },
  { value: 'linear', label: 'Linear' },
  { value: 'spring', label: 'Spring' },
  { value: 'back', label: 'Back' },
];

const DEFAULT_TRANSITION = { type: 'crossfade' as TransitionType, duration: 600, easing: 'ease-in-out' };

function VariantsManager({ design }: { design: Design }) {
  const variants = design.variants ?? [];
  const transition = design.transition ?? DEFAULT_TRANSITION;
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const setVariants = (next: DesignVariant[], coalesceKey: string) =>
    editorStore.update((d) => ({ ...d, variants: next }), { coalesceKey });
  const setTransition = (patch: Partial<typeof DEFAULT_TRANSITION>, key: string) =>
    editorStore.update((d) => ({ ...d, transition: { ...(d.transition ?? DEFAULT_TRANSITION), ...patch } }), { coalesceKey: `transition:${key}` });

  const snapshot = () => ({
    elements: JSON.parse(JSON.stringify(design.elements)) as DesignElement[],
    background: JSON.parse(JSON.stringify(design.canvas.background)) as Design['canvas']['background'],
    accent: design.theme.accent,
  });

  const addVariant = () => {
    const id = newId('var');
    const snap = snapshot();
    const next: DesignVariant[] = [
      ...variants,
      { id, name: `Variant ${variants.length + 1}`, elements: snap.elements, background: snap.background, accent: snap.accent, durationSec: 60 },
    ];
    setVariants(next, 'variants-add');
    toast({ title: 'Variant saved', body: `${variants.length + 1} variant${variants.length === 0 ? '' : 's'} on this design.`, tone: 'success' });
  };

  const applyVariant = (v: DesignVariant) => {
    const ok = window.confirm(`Load “${v.name}” into the canvas? The current canvas is replaced (Ctrl+Z undoes it).`);
    if (!ok) return;
    editorStore.update((d) => ({
      ...d,
      elements: JSON.parse(JSON.stringify(v.elements)) as DesignElement[],
      canvas: v.background ? { ...d.canvas, background: JSON.parse(JSON.stringify(v.background)) as Design['canvas']['background'] } : d.canvas,
      theme: v.accent ? { accent: v.accent } : d.theme,
    }));
    editorStore.select(null);
    toast({ title: 'Variant loaded', body: v.name, tone: 'success' });
  };

  const updateFromCanvas = (v: DesignVariant) => {
    const snap = snapshot();
    setVariants(variants.map((x) => (x.id === v.id ? { ...x, ...snap } : x)), `variant-update:${v.id}`);
    toast({ title: 'Variant updated', body: `${v.name} now matches the canvas.`, tone: 'success' });
  };

  const removeVariant = (v: DesignVariant) => {
    if (!window.confirm(`Delete variant “${v.name}”?`)) return;
    setVariants(variants.filter((x) => x.id !== v.id), `variant-del:${v.id}`);
  };

  const commitRename = (v: DesignVariant) => {
    const name = renameText.trim().slice(0, 60) || v.name;
    setVariants(variants.map((x) => (x.id === v.id ? { ...x, name } : x)), `variant-rename:${v.id}`);
    setRenameId(null);
    setRenameText('');
  };

  const setVariantDuration = (v: DesignVariant, seconds: number) => {
    const durationSec = Math.max(3, Math.min(86_400, Math.round(Number.isFinite(seconds) ? seconds : 60)));
    if (durationSec === v.durationSec) return;
    setVariants(variants.map((x) => (x.id === v.id ? { ...x, durationSec } : x)), `variant-duration:${v.id}`);
  };

  const setBaseDuration = (seconds: number) => {
    const baseDurationSec = Math.max(3, Math.min(86_400, Math.round(Number.isFinite(seconds) ? seconds : 60)));
    editorStore.update((d) => ({ ...d, baseDurationSec }), { coalesceKey: 'variant-base-duration' });
  };

  return (
    <Section title="Variants" icon="copy" defaultOpen={variants.length > 0}>
      <div className="variant-tools">
        <Button size="sm" variant="default" icon="plus" onClick={addVariant} title="Save the current canvas as an alternative look">Save current as variant</Button>
      </div>
      {variants.length === 0 ? (
        <div className="ins-empty-note">No variants yet. Style the canvas, press “Save current as variant”, then change the canvas for the next look.</div>
      ) : (
        <div className="variant-list" role="list" aria-label="Design variants">
          {variants.map((v) => (
            <div className="variant-row" role="listitem" key={v.id}>
              <div className="variant-info">
                {renameId === v.id ? (
                  <div className="variant-rename">
                    <TextInput
                      value={renameText}
                      onChange={setRenameText}
                      maxLength={60}
                      ariaLabel={`Rename variant ${v.name}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(v);
                        if (e.key === 'Escape') { setRenameId(null); setRenameText(''); }
                      }}
                      autoFocus
                    />
                    <IconButton label={`Save name for variant ${v.name}`} icon="check" size="sm" onClick={() => commitRename(v)} />
                    <IconButton label="Cancel rename" icon="close" size="sm" onClick={() => { setRenameId(null); setRenameText(''); }} />
                  </div>
                ) : (
                  <>
                    <span className="variant-name">{v.name}</span>
                    <span className="variant-meta">{v.elements.length} {v.elements.length === 1 ? 'element' : 'elements'}</span>
                  </>
                )}
                <label className="variant-duration" title="How long this variant stays on screen when variants rotate">
                  <span>Show for</span>
                  <NumberInput
                    value={v.durationSec}
                    min={3}
                    max={86_400}
                    step={1}
                    suffix="s"
                    ariaLabel={`Duration for ${v.name}`}
                    onChange={(val) => setVariantDuration(v, val)}
                  />
                </label>
              </div>
              <div className="variant-actions">
                <Button size="sm" variant="ghost" icon="play" onClick={() => applyVariant(v)} title={`Load “${v.name}” into the canvas`}>Apply</Button>
                <IconButton label={`Update ${v.name} from canvas`} icon="download" size="sm" onClick={() => updateFromCanvas(v)} title="Update from canvas" />
                <IconButton label={`Rename ${v.name}`} icon="edit" size="sm" onClick={() => { setRenameId(v.id); setRenameText(v.name); }} title="Rename" />
                <IconButton label={`Delete ${v.name}`} icon="trash" size="sm" onClick={() => removeVariant(v)} title="Delete variant" />
              </div>
            </div>
          ))}
        </div>
      )}
      {variants.length > 0 ? (
        <Field label="Base duration" hint="How long the main canvas shows before the first variant in clock rotation.">
          <NumberInput
            value={design.baseDurationSec ?? 60}
            min={3}
            max={86_400}
            step={1}
            suffix="s"
            ariaLabel="Base duration in seconds"
            onChange={setBaseDuration}
          />
        </Field>
      ) : null}
      <div className="ins-toggle-row" style={{ marginTop: 6 }}>
        <span>Rotate variants in clock</span>
        <Toggle
          checked={design.variantMode === 'rotate'}
          onChange={(v) => editorStore.update((d) => ({ ...d, variantMode: v ? 'rotate' : 'off' }), { coalesceKey: 'variant-mode' })}
          label="Rotate variants in clock"
        />
      </div>
      <Field label="Swap transition" hint="Used when variants rotate and when the clock enters fullscreen.">
        <Select
          value={transition.type}
          onChange={(v) => setTransition({ type: v as TransitionType }, 'type')}
          options={TRANSITION_OPTIONS}
          ariaLabel="Variant transition type"
        />
      </Field>
      {transition.type !== 'none' ? (
        <div className="ins-row2">
          <Field label="Transition time"><NumberInput value={transition.duration} min={100} max={5000} step={50} suffix="ms" ariaLabel="Transition duration" onChange={(v) => setTransition({ duration: v }, 'dur')} /></Field>
          <Field label="Easing">
            <Select value={transition.easing} onChange={(v) => setTransition({ easing: v }, 'ease')} options={TRANSITION_EASINGS} ariaLabel="Transition easing" />
          </Field>
        </div>
      ) : null}
    </Section>
  );
}

/* helpers kept for tests / future property editors */
export function describeSelection(design: Design, ids: string[]): string {
  const els = design.elements.filter((e) => ids.includes(e.id));
  if (!els.length) return 'Canvas';
  if (els.length === 1) return ELEMENT_REGISTRY[els[0].type].label;
  return `${els.length} elements`;
}


