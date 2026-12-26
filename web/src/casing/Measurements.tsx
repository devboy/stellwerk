import { Button, TextArea, TextField } from '../design';
import type { Case } from '../generated/contracts';
import { FormSection } from '../views/ui/FormSection';
import { BankFields } from './BankFields';
import { RowFields } from './RowFields';

type Props = {
  value: Case;
  disabled: boolean;
  onChange(next: (current: Case) => Case): void;
  onProblem(problem: string): void;
};

/** The case measured by hand: its name, sections and rows, and what is known about the figures. */
export function Measurements({ value, disabled, onChange, onProblem }: Props) {
  const setNotes = (notes: (current: string[]) => string[]) =>
    onChange(current => ({ ...current, sourceNotes: notes(current.sourceNotes) }));
  return (
    <details className="geometry-measurements">
      <summary>
        <span className="k-heading">Measure it by hand</span>
        <span className="k-small">Name, sections and rows. The figures are estimates, not a blueprint.</span>
      </summary>
      <FormSection title="This case">
        <div className="form-group">
          <TextField
            label="Case name"
            value={value.name}
            disabled={disabled}
            onChange={name => onChange(current => ({ ...current, name }))}
          />
        </div>
        <div className="form-group">
          <TextArea
            label="How sure are these measurements?"
            value={value.geometryConfidence}
            disabled={disabled}
            onChange={geometryConfidence => onChange(current => ({ ...current, geometryConfidence }))}
          />
        </div>
      </FormSection>
      <BankFields banks={value.banks} disabled={disabled} onChange={onChange} />
      <RowFields value={value} disabled={disabled} onChange={onChange} onProblem={onProblem} />
      <FormSection title="Notes" hint="Where the figures come from.">
        {value.sourceNotes.map((note, index) => (
          <div className="form-group" key={index}>
            <TextArea
              label={`Note ${index + 1}`}
              rows={2}
              value={note}
              disabled={disabled}
              onChange={next => setNotes(notes => notes.map((item, at) => (at === index ? next : item)))}
            />
          </div>
        ))}
        <Button disabled={disabled} onClick={() => setNotes(notes => [...notes, ''])}>
          Add a note
        </Button>
      </FormSection>
    </details>
  );
}
