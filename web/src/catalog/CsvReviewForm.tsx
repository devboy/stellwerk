import { Button, SelectField, TextField, Toggle } from '../design';
import type { Project } from '../generated/contracts';
import { NumberField } from '../views/ui/NumberField';
import { CatalogEditor } from './CatalogEditor';
import type { CsvImportState, CsvReview } from './useCsvImport';

type Props = { review: CsvReview; project: Project; state: CsvImportState; disabled: boolean };

/** One module of the file looked over: new or an update, corrected, confirmed. */
export function CsvReviewForm({
  review: { mode, targetId, draft, confirmed, editorDirty },
  project,
  state,
  disabled,
}: Props) {
  const { change, draftValid, working } = state;
  const edit = (fields: Partial<typeof draft>) => change({ draft: { ...draft, ...fields } });
  return (
    <div className="form-group">
      <div className="form-fields">
        <SelectField label="Bring it in" value={mode} onChange={next => change({ mode: next as CsvReview['mode'] })}>
          <option value="create">As a new module</option>
          <option value="update">As an update to one you have</option>
        </SelectField>
        {mode === 'update' && (
          <SelectField label="Which one" value={targetId} onChange={next => change({ targetId: next })}>
            <option value="">Choose a module</option>
            {project.definitions.map(target => (
              <option key={target.id} value={target.id}>
                {target.manufacturer} {target.model}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      {mode === 'update' ? (
        <div className="form-fields">
          <TextField label="Maker" value={draft.manufacturer} onChange={manufacturer => edit({ manufacturer })} />
          <TextField label="Model" value={draft.model} onChange={model => edit({ model })} />
          <NumberField label="Width (HP)" min="1" step="1" value={draft.hp} onValue={hp => edit({ hp: hp ?? 0 })} />
          <NumberField
            label="Depth behind the panel (mm)"
            optional
            min="0"
            step="0.1"
            value={draft.depthMm}
            onValue={depthMm => edit({ depthMm })}
          />
        </div>
      ) : (
        <CatalogEditor
          definition={draft}
          disabled={disabled}
          drafting
          onSave={next => change({ draft: next, editorDirty: false })}
          onDirtyChange={dirty => {
            if (dirty !== editorDirty) change({ editorDirty: dirty, confirmed });
          }}
        />
      )}
      {!draftValid && (
        <p className="library-blocker" role="alert">
          A maker, a model and a whole number of HP are needed. A depth cannot be negative.
        </p>
      )}
      <Toggle
        label="I have looked it over"
        detail={
          mode === 'create'
            ? 'The file has no height, jacks, controls or picture. Those come afterwards.'
            : 'Your rack and cables stay as they are.'
        }
        on={confirmed}
        onChange={next => change({ confirmed: next })}
      />
      <div className="form-actions">
        <Button
          look="main"
          disabled={disabled || working || !confirmed || !draftValid || editorDirty || (mode === 'update' && !targetId)}
          onClick={() => void state.save()}
        >
          Import module
        </Button>
        <Button onClick={state.close}>Cancel</Button>
      </div>
    </div>
  );
}
