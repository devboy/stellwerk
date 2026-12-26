import { SelectField } from '../design';
import type { Control } from '../generated/contracts';
import { ColorInput } from './ColorInput';

type Look = Pick<Control, 'capFinish' | 'bodyColor' | 'bodyFinish'>;
type Props = { control: Control; onChange(fields: Look): void; disabled: boolean };

/** What a knob is made of, where the photograph misleads. Left alone it is read from the photograph. */
export function KnobLookFields({ control, onChange, disabled }: Props) {
  const finish = (field: 'capFinish' | 'bodyFinish', label: string) => (
    <SelectField
      label={label}
      value={control[field] ?? ''}
      onChange={value => onChange({ [field]: value || undefined })}
      disabled={disabled}
    >
      <option value="">As photographed</option>
      <option value="plastic">Plastic</option>
      <option value="metal">Metal</option>
    </SelectField>
  );
  return (
    <>
      {finish('capFinish', 'Cap finish')}
      <ColorInput
        label="Body colour"
        plain="as photographed"
        value={control.bodyColor}
        onValue={bodyColor => onChange({ bodyColor })}
        disabled={disabled}
      />
      {finish('bodyFinish', 'Body finish')}
    </>
  );
}
