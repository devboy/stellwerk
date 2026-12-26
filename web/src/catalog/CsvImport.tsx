import { Button, Field } from '../design';
import type { Definition, ModuleDraft, Project } from '../generated/contracts';
import { csvPowerSummary } from '../model/libraryDraft';
import { counted } from '../model/counted';
import { FormSection } from '../views/ui/FormSection';
import { CsvReviewForm } from './CsvReviewForm';
import { useCsvImport } from './useCsvImport';

function CsvEntry({ module, chosen, onChoose }: { module: ModuleDraft; chosen: boolean; onChoose(): void }) {
  const { manufacturer, model, hp, depthMm, occurrences } = module;
  return (
    <button type="button" className="library-record" onClick={onChoose} aria-pressed={chosen}>
      <strong>
        {manufacturer && `${manufacturer} · `}
        {model}
      </strong>
      {!manufacturer && <em>No maker is named. Open it and enter one.</em>}
      <span>
        {hp} HP · {depthMm === null ? 'depth not given' : `${depthMm} mm deep`} · {counted(occurrences, 'time')} in the
        rack
      </span>
      <small>Power draw {csvPowerSummary(module)}</small>
    </button>
  );
}

type Props = {
  project: Project;
  disabled: boolean;
  onSave(definition: Definition): Promise<boolean>;
  onCreate(definition: Definition): Promise<boolean>;
  onDraftChange(open: boolean): void;
};

/** Reads names and sizes from a ModularGrid export; everything else about a module has to be added by hand. */
export function CsvImport(props: Props) {
  const state = useCsvImport(props),
    { notice, file, modules, conflicts, review, working } = state;
  return (
    <FormSection
      title="ModularGrid CSV"
      hint="Brings in names, widths and depths. Jacks, controls and pictures are added afterwards."
    >
      {notice && <p role="status">{notice}</p>}
      <Field label="CSV file">
        {({ id }) => (
          <input
            id={id}
            type="file"
            accept=".csv,text/csv"
            onChange={event => state.choose(event.currentTarget.files?.[0] ?? null)}
          />
        )}
      </Field>
      <Button disabled={!file || working} onClick={() => void state.look()}>
        Look inside
      </Button>
      {conflicts.length > 0 && (
        <div className="library-blocker" role="alert">
          <strong>The file lists a module more than once, with different details</strong>
          <ul>
            {conflicts.map(conflict => (
              <li key={conflict.moduleId}>
                Module {conflict.moduleId}, lines {conflict.rows.join(', ')}: {conflict.fields.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {modules.length > 0 && (
        <div className="library-preview" aria-label="What is in the file">
          {modules.map(module => (
            <CsvEntry
              key={module.moduleId}
              module={module}
              chosen={review?.module.moduleId === module.moduleId}
              onChoose={() => state.select(module)}
            />
          ))}
          {review && (
            <CsvReviewForm
              key={review.module.moduleId}
              review={review}
              project={props.project}
              state={state}
              disabled={props.disabled}
            />
          )}
        </div>
      )}
    </FormSection>
  );
}
