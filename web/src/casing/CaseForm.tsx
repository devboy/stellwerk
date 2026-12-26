import type { FormEvent } from 'react';
import { Button } from '../design';
import type { Case } from '../generated/contracts';
import { FormSection } from '../views/ui/FormSection';
import { CaseFactFields } from './CaseFactFields';
import './case-settings.css';
import { geometryProblem, withFreshGeometryPlacements } from './formDraft';
import { GeometryConflicts } from './GeometryConflicts';
import { Measurements } from './Measurements';
import { useGeometryDraft } from './useGeometryDraft';

type Props = {
  value: Case;
  onSave(value: Case): void;
  onDirtyChange(dirty: boolean): void;
  /** To the view, where size and rows are chosen on the case itself. */
  onResize(): void;
  disabled: boolean;
};

export function CaseForm({ value, onSave, onDirtyChange, onResize, disabled }: Props) {
  const { draft, setDraft, conflicts, message, setMessage, dirty, keepMine, discardMine } = useGeometryDraft(
    value,
    onDirtyChange,
  );
  /** A case that comes in any size has its shape chosen on the case, so there is nothing to measure. */
  const free = value.body === 'travel' || value.body === 'fold';
  const save = (event: FormEvent) => {
    event.preventDefault();
    const problem = geometryProblem(draft);
    setMessage(problem ?? '');
    if (!problem) onSave(withFreshGeometryPlacements(draft, value));
  };
  return (
    <form onSubmit={save} aria-label="Case settings">
      <FormSection
        title="Power and depth"
        hint="What the supplies give and how deep modules may be. Leave empty what you do not know."
      >
        <CaseFactFields
          value={draft.limits}
          disabled={disabled}
          onChange={limits => setDraft(({ limits: _, ...current }) => ({ ...current, ...(limits && { limits }) }))}
        />
      </FormSection>
      <FormSection title="Size and rows" hint="These are normally changed right on the case, in the view.">
        <Button onClick={onResize}>Change them on the case</Button>
      </FormSection>
      {!free && <Measurements value={draft} disabled={disabled} onChange={setDraft} onProblem={setMessage} />}
      {conflicts.length > 0 && (
        <GeometryConflicts
          conflicts={conflicts}
          disabled={disabled}
          onKeepMine={keepMine}
          onDiscardMine={discardMine}
        />
      )}
      <div className="form-footer">
        {message && (
          <p role="status" className="k-small">
            {message}
          </p>
        )}
        <Button submit look="main" disabled={disabled || conflicts.length > 0 || !dirty}>
          {free ? 'Save power and depth' : 'Save case'}
        </Button>
      </div>
    </form>
  );
}
