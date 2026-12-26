import { SelectField } from '../design';
import type { Control } from '../generated/contracts';
import { ColorInput } from './ColorInput';

type Look = Pick<Control, 'capFinish' | 'bodyColor' | 'bodyFinish'>;
type Props = { control: Control; onChange(fields: Look): void; disabled: boolean };

/** What a knob is made of, where the picture misleads. Left alone it is read from the picture. */
export function KnobLookFields({ control, onChange, disabled }: Props) {
  const finish = (field: 'capFinish' | 'bodyFinish', label: string) => (
    <SelectField
      label={label}
      value={control[field] ?? ''}
      onChange={value => onChange({ [field]: value || undefined })}
      disabled={disabled}
    >
      <option value="">As pictured</option>
      <option value="plastic">Plastic</option>
      <option value="metal">Metal</option>
      {field === 'capFinish' && <option value="clear">Clear, lit</option>}
    </SelectField>
  );
  return (
    <>
      {finish('capFinish', 'Cap finish')}
      <ColorInput
        label="Body colour"
        plain="as pictured"
        value={control.bodyColor}
        onValue={bodyColor => onChange({ bodyColor })}
        disabled={disabled}
      />
      {finish('bodyFinish', 'Body finish')}
    </>
  );
}
