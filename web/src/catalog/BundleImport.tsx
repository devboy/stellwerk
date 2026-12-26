import { Button, Field } from '../design';
import type { Project } from '../generated/contracts';
import { FormSection } from '../views/ui/FormSection';
import { BundleModule } from './BundleModule';
import { useBundleImport, type ApplyBundle } from './useBundleImport';

export type { ApplyBundle };

/** Brings in modules exported from another project, after a look at what would change. */
export function BundleImport({
  project,
  given,
  disabled,
  onApplyBundle,
}: {
  project: Project;
  /** A file that was opened elsewhere. */ given: File | null;
  disabled: boolean;
  onApplyBundle: ApplyBundle;
}) {
  const state = useBundleImport(project, given, onApplyBundle),
    { notice, bundle, preview, working } = state;
  return (
    <FormSection
      title="Module file"
      hint="A .stellwerk-module file with modules and their pictures. You see what is in it before anything changes."
    >
      {notice && <p role="status">{notice}</p>}
      <Field label="Module file">
        {({ id }) => (
          <input
            id={id}
            type="file"
            accept=".stellwerk-module,.zip,application/zip"
            onChange={event => state.choose(event.currentTarget.files?.[0] ?? null)}
          />
        )}
      </Field>
      <div className="form-actions">
        <Button disabled={!bundle || working} onClick={() => void state.look(bundle)}>
          Look inside
        </Button>
        {preview && <Button onClick={state.cancel}>Cancel</Button>}
      </div>
      {preview && (
        <div className="library-preview" aria-label="What is in the file">
          {preview.definitions.map(entry => (
            <BundleModule key={entry.definition.id} entry={entry} state={state} />
          ))}
          <Button look="main" disabled={disabled || working || state.blocked} onClick={() => void state.apply()}>
            Import
          </Button>
        </div>
      )}
    </FormSection>
  );
}
