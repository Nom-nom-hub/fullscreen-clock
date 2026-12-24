import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CITIES, searchCities } from '../clock/cities';
import { formatUtcOffset, getZonedParts } from '../clock/time';
import type { Gradient, GradientStop } from '../schema/types';
import { normalizeHex } from './color';

/* ---------------------------------- Icons ---------------------------------- */

const ICONS: Record<string, string> = {
  library: 'M4 5h6v14H4zM14 5h6v14h-6zM7 3v2M17 3v2',
  studio: 'M4 20l4-1 10-10-3-3L5 16zM13 8l3 3M4 20h16',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  settings: 'M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM19 12l1.8-1-1.5-2.6-2 .6-1.6-1.6.6-2L13.7 4 12.7 6h-1.4L10.3 4 7.7 5.4l.6 2L6.7 9l-2-.6L3.2 11 5 12l-1.8 1 1.5 2.6 2-.6 1.6 1.6-.6 2L10.3 20l1-2h1.4l1 2 2.6-1.4-.6-2 1.6-1.6 2 .6 1.5-2.6z',
  undo: 'M9 7L4 12l5 5M4 12h10a5 5 0 010 10h-2',
  redo: 'M15 7l5 5-5 5M20 12H10a5 5 0 000 10h2',
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff: 'M3 3l18 18M10.6 5.2A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 3.9M6.5 6.6A17 17 0 002 12s4 7 10 7c1.4 0 2.7-.4 3.9-.9',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  unlock: 'M6 11h12v9H6zM8 11V8a4 4 0 017.5-2',
  star: 'M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.8 6.7 19.9l1.2-6L3.4 9.8l6-.7z',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  monitor: 'M3 5h18v11H3zM8 20h8M12 16v4',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  close: 'M6 6l12 12M18 6L6 18',
  chevronDown: 'M6 9l6 6 6-6',
  chevronRight: 'M9 6l6 6-6 6',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  alignLeft: 'M4 4v16M8 8h10M8 16h6',
  alignRight: 'M20 4v16M6 8h10M10 16h6',
  alignTop: 'M4 4h16M8 8v10M16 8v6',
  alignBottom: 'M4 20h16M8 6v10M16 10v6',
  alignCenterH: 'M12 4v16M6 9h12M8 15h8',
  alignCenterV: 'M4 12h16M9 6v12M15 8v8',
  zoomIn: 'M10 4a6 6 0 100 12 6 6 0 000-12zM14.5 14.5L20 20M10 7v6M7 10h6',
  zoomOut: 'M10 4a6 6 0 100 12 6 6 0 000-12zM14.5 14.5L20 20M7 10h6',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16.5 16.5L21 21',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  timer: 'M12 7v5l3 2M9 2h6M12 2v3M12 21a8 8 0 100-16 8 8 0 000 16z',
  alarm: 'M12 7v5l3 2M12 21a8 8 0 100-16 8 8 0 000 16zM5 3L2 6M19 3l3 3',
  cloud: 'M7 18a4 4 0 01-.5-8 6 6 0 0111.5 1.5A3.5 3.5 0 0118 18z',
  drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  front: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  back: 'M3 8l9 5 9-5M12 3L3 8M12 3l9 5M5 11v6l7 4 7-4v-6',
  check: 'M5 12l5 5 9-10',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  reset: 'M4 12a8 8 0 108-8H8M8 4L5 7l3 3',
  skip: 'M6 5l9 7-9 7zM18 5v14',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9a1.2 1.2 0 100 .01',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  type: 'M5 6V4h14v2M12 4v16M9 20h6',
  palette: 'M12 3a9 9 0 100 18c1.5 0 2-1 2-2s-.6-1.6-.2-2.4c.4-.8 1.2-.6 2.2-.6H18a3 3 0 003-3.2A9 9 0 0012 3zM7.5 11.5a1 1 0 100 .01M10.5 7.5a1 1 0 100 .01M15 7.5a1 1 0 100 .01M17 12.5a1 1 0 100 .01',
  warning: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  circle: 'M12 4a8 8 0 100 16 8 8 0 000-16z',
  share: 'M8 12a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM21 6a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM21 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM8.2 10.9l7.6-3.7M8.2 13.1l7.6 3.7',
  clipboard: 'M9 5h6v2H9zM9 6H6v14h12V6h-3M9 11h6M9 15h4',
  package: 'M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8M7.5 5.5l9 5',
  drop: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M17 13h.01M8 14h8',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.4 9a2.7 2.7 0 115.2.9c0 1.6-2.6 1.8-2.6 3.6M12 17v.5',
};

export function Icon({ name, size = 16, filled = false, className }: { name: string; size?: number; filled?: boolean; className?: string }) {
  const d = ICONS[name] ?? ICONS.circle;
  return (
    <svg
      className={`icon ${className ?? ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  );
}

/* ---------------------------------- Buttons ---------------------------------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'ghost' | 'danger' | 'accentSoft';
  size?: 'sm' | 'md' | 'lg';
  icon?: string;
  iconFilled?: boolean;
  active?: boolean;
};

export function Button({ variant = 'default', size = 'md', icon, iconFilled, active, children, className, type = 'button', ...rest }: BtnProps) {
  return (
    <button type={type} className={`btn btn-${variant} btn-${size} ${active ? 'is-active' : ''} ${!children ? 'btn-icon' : ''} ${className ?? ''}`} {...rest}>
      {icon ? <Icon name={icon} size={size === 'sm' ? 14 : 16} filled={iconFilled} /> : null}
      {children ? <span>{children}</span> : null}
    </button>
  );
}

export function IconButton({ label, icon, filled, active, variant = 'ghost', size = 'md', className, ...rest }: { label: string; icon: string; filled?: boolean; active?: boolean; variant?: BtnProps['variant']; size?: 'sm' | 'md' } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`btn btn-${variant} btn-${size} btn-icon ${active ? 'is-active' : ''} ${className ?? ''}`} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={size === 'sm' ? 14 : 16} filled={filled} />
    </button>
  );
}

/* ---------------------------------- Fields ---------------------------------- */

export function Field({ label, hint, children, inline, className }: { label?: ReactNode; hint?: ReactNode; children: ReactNode; inline?: boolean; className?: string }) {
  return (
    <div className={`field ${inline ? 'field-inline' : ''} ${className ?? ''}`}>
      {label ? <div className="field-label">{label}</div> : null}
      <div className="field-control">{children}</div>
      {hint ? <div className="field-hint">{hint}</div> : null}
    </div>
  );
}

export function Section({ title, right, children, defaultOpen = true, icon }: { title: string; right?: ReactNode; children: ReactNode; defaultOpen?: boolean; icon?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`ins-section ${open ? 'is-open' : ''}`}>
      <button type="button" className="ins-section-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="ins-section-title">{icon ? <Icon name={icon} size={14} /> : null}{title}</span>
        <span className="ins-section-tools" onClick={(e) => e.stopPropagation()}>
          {right}
          <span className="ins-chevron"><Icon name="chevronDown" size={14} /></span>
        </span>
      </button>
      {open ? <div className="ins-section-body">{children}</div> : null}
    </section>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`toggle ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-thumb" />
    </button>
  );
}

export function Slider({ value, onChange, min = 0, max = 100, step = 1, suffix, disabled, ariaLabel }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string; disabled?: boolean; ariaLabel?: string }) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min || 1)) * 100));
  const decimals = step < 0.01 ? 3 : step < 1 ? 2 : 0;
  return (
    <div className={`slider ${disabled ? 'is-disabled' : ''}`}>
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={{ '--pct': `${pct}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="slider-value">{Number(value).toFixed(decimals)}{suffix ?? ''}</span>
    </div>
  );
}

export function NumberInput({ value, onChange, min, max, step = 1, suffix, ariaLabel, disabled, className }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string; ariaLabel?: string; disabled?: boolean; className?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(Math.round(value * 100) / 100)), [value]);
  const commit = (raw: string) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      setText(String(value));
      return;
    }
    let v = min !== undefined ? Math.max(min, n) : n;
    if (max !== undefined) v = Math.min(max, v);
    onChange(v);
    setText(String(v));
  };
  return (
    <div className={`numinput ${className ?? ''}`}>
      <input
        type="number"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={text}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n)) {
            let v = min !== undefined ? Math.max(min, n) : n;
            if (max !== undefined) v = Math.min(max, v);
            onChange(v);
          }
        }}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }}
      />
      {suffix ? <span className="numinput-suffix">{suffix}</span> : null}
    </div>
  );
}

export function TextInput({ value, onChange, placeholder, ariaLabel, maxLength, className, onKeyDown, autoFocus }: { value: string; onChange: (v: string) => void; placeholder?: string; ariaLabel?: string; maxLength?: number; className?: string; onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>; autoFocus?: boolean }) {
  return (
    <input
      className={`input ${className ?? ''}`}
      type="text"
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      maxLength={maxLength}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}

export function TextArea({ value, onChange, rows = 3, placeholder, ariaLabel, maxLength = 400 }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; ariaLabel?: string; maxLength?: number }) {
  return <textarea className="input textarea" rows={rows} value={value} placeholder={placeholder} aria-label={ariaLabel} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />;
}

export interface Option {
  value: string;
  label: string;
}

export function Select({ value, onChange, options, ariaLabel, className, disabled }: { value: string; onChange: (v: string) => void; options: Option[]; ariaLabel?: string; className?: string; disabled?: boolean }) {
  return (
    <div className={`select ${disabled ? 'is-disabled' : ''} ${className ?? ''}`}>
      <select value={value} aria-label={ariaLabel} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <span className="select-caret"><Icon name="chevronDown" size={14} /></span>
    </div>
  );
}

export function Segmented({ value, onChange, options, ariaLabel, full }: { value: string; onChange: (v: string) => void; options: Option[]; ariaLabel?: string; full?: boolean }) {
  return (
    <div className={`segmented ${full ? 'is-full' : ''}`} role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`segmented-item ${value === o.value ? 'is-active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------- Color ---------------------------------- */

const SWATCHES = ['#ffffff', '#f2efe9', '#ffb86b', '#ff6b4a', '#ff4d8d', '#b56bff', '#6c8cff', '#4dc3ff', '#7df9c7', '#59d499', '#ffd166', '#9aa3b5', '#3a3f4d', '#121318', '#000000'];

export function ColorField({ value, onChange, allowNull, label }: { value: string | null | undefined; onChange: (v: string | null) => void; allowNull?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const safe = value ?? '#ffffff';
  const hex = normalizeHex(safe) ?? '#ffffff';
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // The popover is portalled to <body> and clamped to the viewport, so it never
  // runs off the right or bottom edge of a narrow Inspector panel.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const update = () => {
      const b = btnRef.current?.getBoundingClientRect();
      if (!b) return;
      const pw = popRef.current?.offsetWidth ?? 240;
      const ph = popRef.current?.offsetHeight ?? 230;
      const left = Math.max(8, Math.min(b.right - pw, window.innerWidth - pw - 8));
      let top = b.bottom + 6;
      if (top + ph > window.innerHeight - 8) top = Math.max(8, b.top - ph - 6);
      setPos({ left, top });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const pop = open
    ? createPortal(
        <div
          className="colorfield-pop"
          role="dialog"
          aria-label="Choose color"
          ref={popRef}
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, visibility: pos ? 'visible' : 'hidden' }}
        >
          <div className="colorfield-pop-top">
            <input type="color" value={hex} aria-label="Color picker" onChange={(e) => onChange(e.target.value)} />
            <TextInput value={value == null ? '' : safe} placeholder="#rrggbb or rgba()" ariaLabel="Color value" onChange={(v) => onChange(v)} />
          </div>
          <div className="colorfield-swatches">
            {SWATCHES.map((c) => (
              <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`Use ${c}`} onClick={() => { onChange(c); setOpen(false); }} />
            ))}
          </div>
          <div className="colorfield-alpha">
            {[0.1, 0.25, 0.5, 0.75, 1].map((a) => (
              <button key={a} type="button" className="chip chip-sm" onClick={() => onChange(toRgba(hex, a))}>{Math.round(a * 100)}%</button>
            ))}
          </div>
        </div>,
        document.body
      )
    : null;
  return (
    <div className={`colorfield ${value == null ? 'is-auto' : ''}`} ref={ref}>
      <button type="button" className="colorfield-swatch" ref={btnRef} aria-pressed={open} aria-label={label ? `${label} color` : 'Color'} onClick={() => setOpen((o) => !o)}>
        <span className="colorfield-chip" style={{ background: value == null ? 'repeating-conic-gradient(#555 0% 25%, #333 0% 50%) 50% / 8px 8px' : safe }} />
        <span className="colorfield-hex">{value == null ? 'Inherit' : hex.toUpperCase()}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {allowNull && value != null ? (
        <button type="button" className="colorfield-auto" title="Use base color" onClick={() => onChange(null)}>Auto</button>
      ) : null}
      {pop}
    </div>
  );
}

function toRgba(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* ---------------------------------- Gradient editor ---------------------------------- */

export function GradientEditor({ value, onChange }: { value: Gradient; onChange: (g: Gradient) => void }) {
  const stops = value.stops ?? [];
  const setStop = (i: number, patch: Partial<GradientStop>) => onChange({ ...value, stops: stops.map((s, idx) => (idx === i ? { ...s, ...patch } : s)) });
  const addStop = () => {
    if (stops.length >= 6) return;
    onChange({ ...value, stops: [...stops, { color: '#ffffff', position: 0.5 }] });
  };
  const removeStop = (i: number) => {
    if (stops.length <= 2) return;
    onChange({ ...value, stops: stops.filter((_, idx) => idx !== i) });
  };
  const preview = value.type === 'radial'
    ? `radial-gradient(circle at 50% 50%, ${[...stops].sort((a, b) => a.position - b.position).map((s) => `${s.color} ${Math.round(s.position * 100)}%`).join(', ')})`
    : `linear-gradient(${value.angle}deg, ${[...stops].sort((a, b) => a.position - b.position).map((s) => `${s.color} ${Math.round(s.position * 100)}%`).join(', ')})`;
  return (
    <div className="gradient-editor">
      <div className="gradient-preview" style={{ background: preview }} />
      <div className="gradient-row">
        <Segmented
          value={value.type}
          onChange={(v) => onChange({ ...value, type: v as Gradient['type'] })}
          options={[{ value: 'linear', label: 'Linear' }, { value: 'radial', label: 'Radial' }]}
        />
        {value.type === 'linear' ? (
          <div className="gradient-angle">
            <Slider value={value.angle} min={0} max={360} step={1} suffix="°" ariaLabel="Gradient angle" onChange={(a) => onChange({ ...value, angle: a })} />
          </div>
        ) : null}
      </div>
      {stops.map((s, i) => (
        <div className="gradient-stop" key={i}>
          <ColorField value={s.color} onChange={(c) => setStop(i, { color: c ?? '#ffffff' })} label={`Stop ${i + 1}`} />
          <Slider value={s.position} min={0} max={1} step={0.01} ariaLabel={`Stop ${i + 1} position`} onChange={(p) => setStop(i, { position: p })} />
          <IconButton label="Remove stop" icon="close" size="sm" onClick={() => removeStop(i)} disabled={stops.length <= 2} />
        </div>
      ))}
      <Button size="sm" variant="ghost" icon="plus" onClick={addStop} disabled={stops.length >= 6}>Add stop</Button>
    </div>
  );
}

/* ---------------------------------- Timezone picker ---------------------------------- */

export function TimezoneField({ value, onChange, allowLocal = true, ariaLabel }: { value: string; onChange: (tz: string) => void; allowLocal?: boolean; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const results = useMemo(() => searchCities(query, 40), [query]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);
  const current = !value || value === 'local' ? 'Local time' : value.replace(/_/g, ' ');
  const now = Date.now();
  return (
    <div className="tzfield" ref={ref}>
      <button type="button" className="tzfield-btn" aria-label={ariaLabel ?? 'Timezone'} onClick={() => { setOpen((o) => !o); setQuery(''); }}>
        <Icon name="clock" size={14} />
        <span className="tzfield-current">{current}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {open ? (
        <div className="tzfield-pop" role="listbox" aria-label="Choose timezone">
          <div className="tzfield-search">
            <Icon name="search" size={14} />
            <input autoFocus type="text" value={query} placeholder="Search city or zone…" aria-label="Search timezone" onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="tzfield-list">
            {allowLocal && !query ? (
              <button type="button" role="option" aria-selected={!value || value === 'local'} className="tzfield-item" onClick={() => { onChange('local'); setOpen(false); }}>
                <span>Local time</span>
                <span className="tzfield-meta">{formatUtcOffset(-new Date().getTimezoneOffset())}</span>
              </button>
            ) : null}
            {results.map((c) => {
              const off = getZonedParts(now, c.tz).offsetMinutes;
              return (
                <button key={`${c.city}-${c.tz}`} type="button" role="option" aria-selected={value === c.tz} className="tzfield-item" onClick={() => { onChange(c.tz); setOpen(false); }}>
                  <span>{c.city}<em>{c.country}</em></span>
                  <span className="tzfield-meta">{formatUtcOffset(off)}</span>
                </button>
              );
            })}
            {results.length === 0 ? (
              <button type="button" className="tzfield-item" onClick={() => { onChange(query.trim()); setOpen(false); }}>
                <span>Use “{query.trim()}” as IANA zone</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------- Duration ---------------------------------- */

export function DurationField({ value, onChange }: { value: number; onChange: (seconds: number) => void }) {
  const total = Math.max(0, Math.round(value));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const set = (nh: number, nm: number, ns: number) => onChange(Math.max(0, nh * 3600 + nm * 60 + ns));
  return (
    <div className="duration">
      <NumberInput value={h} min={0} max={23} suffix="h" ariaLabel="Hours" onChange={(v) => set(h, m, s)} />
      <NumberInput value={m} min={0} max={59} suffix="m" ariaLabel="Minutes" onChange={(v) => set(h, v, s)} />
      <NumberInput value={s} min={0} max={59} suffix="s" ariaLabel="Seconds" onChange={(v) => set(h, m, v)} />
    </div>
  );
}

/* ---------------------------------- Modal ---------------------------------- */

export function Modal({ open, title, children, onClose, footer, width = 460 }: { open: boolean; title: string; children: ReactNode; onClose: () => void; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ width }}>
        <div className="modal-head">
          <h3>{title}</h3>
          <IconButton label="Close" icon="close" onClick={onClose} />
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

export { CITIES };
