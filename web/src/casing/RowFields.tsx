import { Button, SelectField, TextField } from '../design';
import { PITCH_MM, SHALLOW_PITCH_MM, type Case, type Row } from '../generated/contracts';
import { formatName, SHALLOW } from '../model/rowFormat';
import { FormSection } from '../views/ui/FormSection';
import { NumberField } from '../views/ui/NumberField';
import { fromTable } from './angle';

type Props = {
  value: Case;
  disabled: boolean;
  onChange(next: (current: Case) => Case): void;
  onProblem(problem: string): void;
};

const SIZES = [
  ['capacityHp', 'Width (HP)', '1'],
  ['pitchMm', 'Row height (mm)', 'any'],
  ['offsetMm', 'Down from the section’s top (mm)', 'any'],
] as const;

/** The rows of rails, and the section each belongs to. */
export function RowFields({ value: { rows, banks, placements }, disabled, onChange, onProblem }: Props) {
  const update = (id: string, fields: Partial<Row>) =>
    onChange(current => ({ ...current, rows: current.rows.map(row => (row.id === id ? { ...row, ...fields } : row)) }));
  const add = () => {
    const bankId = banks[0]?.id;
    if (!bankId) {
      onProblem('Add a section before adding a row.');
      return;
    }
    onChange(current => ({
      ...current,
      rows: [
        ...current.rows,
        {
          id: `row-${Date.now()}`,
          bankId,
          label: `Row ${current.rows.length + 1}`,
          capacityHp: 126,
          pitchMm: PITCH_MM,
          offsetMm: 0,
        },
      ],
    }));
  };
  const filled = new Set(placements.map(placement => placement.rowId));
  return (
    <FormSection title="Rows" hint="Changing a row leaves the modules in it where they are.">
      {rows.map((row, index) => (
        <fieldset className="form-group" key={row.id}>
          <legend>
            Row {index + 1}
            {filled.has(row.id) && <small> · has modules</small>}
          </legend>
          <div className="form-fields">
            <TextField
              label="Name"
              value={row.label}
              disabled={disabled}
              onChange={label => update(row.id, { label })}
            />
            <SelectField
              label="Section"
              value={row.bankId}
              disabled={disabled}
              onChange={bankId => update(row.id, { bankId })}
            >
              {banks.map(bank => (
                <option key={bank.id} value={bank.id}>
                  {bank.label}, {fromTable(bank.tiltDeg)}°
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Takes"
              value={row.format ?? ''}
              disabled={disabled}
              onChange={value => {
                const format = SHALLOW.find(option => option === value);
                update(row.id, { format, pitchMm: format ? SHALLOW_PITCH_MM : PITCH_MM });
              }}
            >
              {[undefined, ...SHALLOW].map(option => (
                <option key={option ?? ''} value={option ?? ''}>
                  {formatName(option)} modules
                </option>
              ))}
            </SelectField>
            {SIZES.map(([key, label, step]) => (
              <NumberField
                key={key}
                label={label}
                step={step}
                value={row[key]}
                disabled={disabled}
                onValue={next => update(row.id, { [key]: next })}
              />
            ))}
          </div>
        </fieldset>
      ))}
      <Button disabled={disabled} onClick={add}>
        Add a row
      </Button>
    </FormSection>
  );
}
