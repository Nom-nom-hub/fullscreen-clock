import type { FieldDef } from '../elements/registry';
import { ColorField, DurationField, NumberInput, Segmented, Select, Slider, TextArea, TextInput, TimezoneField, Toggle } from '../components/ui';

interface Props {
  def: FieldDef;
  value: unknown;
  onChange: (value: unknown) => void;
}

export function FieldControl({ def, value, onChange }: Props) {
  switch (def.type) {
    case 'text':
      return <TextInput value={typeof value === 'string' ? value : ''} onChange={onChange} ariaLabel={def.label} placeholder={def.hint} />;
    case 'textarea':
      return <TextArea value={typeof value === 'string' ? value : ''} onChange={onChange} ariaLabel={def.label} rows={3} />;
    case 'number':
      return <NumberInput value={Number(value ?? 0)} onChange={onChange} min={def.min} max={def.max} step={def.step} suffix={def.unit} ariaLabel={def.label} />;
    case 'slider':
      return <Slider value={Number(value ?? 0)} onChange={onChange} min={def.min} max={def.max} step={def.step} suffix={def.unit} ariaLabel={def.label} />;
    case 'color':
      return <ColorField value={value as string | null} onChange={onChange} allowNull={def.allowNull} label={def.label} />;
    case 'toggle':
      return <Toggle checked={!!value} onChange={onChange} label={def.label} />;
    case 'select':
      return <Select value={String(value ?? '')} onChange={onChange} options={def.options ?? []} ariaLabel={def.label} />;
    case 'segmented':
      if ((def.options?.length ?? 0) > 4) {
        return <Select value={String(value ?? '')} onChange={onChange} options={def.options ?? []} ariaLabel={def.label} />;
      }
      return <Segmented value={String(value ?? '')} onChange={onChange} options={def.options ?? []} ariaLabel={def.label} full />;
    case 'timezone':
      return <TimezoneField value={typeof value === 'string' ? value : 'local'} onChange={onChange} />;
    case 'duration':
      return <DurationField value={Number(value ?? 0)} onChange={onChange} />;
    default:
      return null;
  }
}
