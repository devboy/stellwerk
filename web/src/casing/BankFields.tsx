import { Button, TextField } from '../design';
import type { Bank, Case } from '../generated/contracts';
import { FormSection } from '../views/ui/FormSection';
import { NumberField } from '../views/ui/NumberField';
import { fromTable } from './angle';

type Props = { banks: readonly Bank[]; disabled: boolean; onChange(next: (current: Case) => Case): void };

const PLACES = [
  ['xMm', 'Position X (mm)'],
  ['yMm', 'Position Y (mm)'],
  ['zMm', 'Position Z (mm)'],
  ['wallDepthMm', 'Depth behind the rails (mm)'],
] as const;

/** The sections of a case: each holds rows at one angle. */
export function BankFields({ banks, disabled, onChange }: Props) {
  const update = (id: string, fields: Partial<Bank>) =>
    onChange(current => ({
      ...current,
      banks: current.banks.map(bank => (bank.id === id ? { ...bank, ...fields } : bank)),
    }));
  const add = () =>
    onChange(current => ({
      ...current,
      banks: [
        ...current.banks,
        {
          id: `bank-${Date.now()}`,
          label: `Section ${current.banks.length + 1}`,
          tiltDeg: 0,
          xMm: 0,
          yMm: 0,
          zMm: 0,
          wallDepthMm: 80,
        },
      ],
    }));
  return (
    <FormSection
      title="Sections"
      hint="Each holds rows at one angle. From the table, 0° lies flat and 90° stands upright."
    >
      {banks.map((bank, index) => (
        <fieldset className="form-group" key={bank.id}>
          <legend>Section {index + 1}</legend>
          <div className="form-fields">
            <TextField
              label="Name"
              value={bank.label}
              disabled={disabled}
              onChange={label => update(bank.id, { label })}
            />
            <NumberField
              label="Angle from the table (°)"
              step="any"
              value={fromTable(bank.tiltDeg)}
              disabled={disabled}
              onValue={angle => update(bank.id, { tiltDeg: fromTable(angle ?? 0) })}
            />
            {PLACES.map(([key, label]) => (
              <NumberField
                key={key}
                label={label}
                step="any"
                value={bank[key]}
                disabled={disabled}
                onValue={value => update(bank.id, { [key]: value })}
              />
            ))}
          </div>
        </fieldset>
      ))}
      <Button disabled={disabled} onClick={add}>
        Add a section
      </Button>
    </FormSection>
  );
}
