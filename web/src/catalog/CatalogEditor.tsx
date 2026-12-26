import { useEffect, useState, type FormEvent } from 'react';
import { backend } from '../backend';
import { Button } from '../design';
import type { Definition, Project } from '../generated/contracts.ts';
import { panelScrews } from '../hardware/panelScrews';
import { hasPanelAssetProvenance } from '../model/libraryDraft';
import { counted } from '../model/counted';
import { AnchorSection } from './AnchorSection';
import './catalog.css';
import { definitionProblem } from './definitionProblem';
import { controlsInPlace, definitionToSave } from './definitionToSave';
import { DraftConflicts } from './DraftConflicts';
import { ModuleDetails } from './ModuleDetails';
import { PanelImageSection } from './PanelImageSection';
import { PanelsSection } from './PanelsSection';
import { PlaceList } from './PlaceList';
import { SourcesSection } from './SourcesSection';
import { useCatalogDraft } from './useCatalogDraft';
import { usePanelImage } from './usePanelImage';

type Props = {
  definition: Definition;
  project?: Project;
  onSave: (definition: Definition) => void;
  onDirtyChange: (dirty: boolean) => void;
  disabled: boolean;
  /** The module is not in the library yet: the button only takes over what was typed, whoever shows the form saves. */
  drafting?: boolean;
};

/** Edits one module of the library. Another module starts over. */
export function CatalogEditor(props: Props) {
  return <DefinitionForm key={props.definition.id} {...props} />;
}

/** What a change here does to the rack. */
function impact(count: number) {
  if (!count) return 'Not in your rack yet.';
  return `${count === 1 ? 'Your rack has one. What you change here applies to it' : `Your rack has ${count}. What you change here applies to all of them`}; cables, places and settings stay.`;
}

function DefinitionForm({ definition, project, onSave, onDirtyChange, disabled, drafting }: Props) {
  const { draft, setDraft, conflicts, reviewed, saved, dirty, keepMine, takeIncoming } = useCatalogDraft(definition);
  const image = usePanelImage({ definition, draft, setDraft, saved });
  const [message, setMessage] = useState('');
  const locked = disabled || image.uploading;
  useEffect(() => {
    onDirtyChange(dirty || image.pending);
  }, [dirty, image.pending, onDirtyChange]);
  const change = (fields: Partial<typeof draft>) => setDraft(current => ({ ...current, ...fields }));
  // Long labels are working notes about how the drawing was made. They stay in the data and out of the way.
  const pictureSource =
    draft.panelAsset && hasPanelAssetProvenance(draft.panelAsset.source) ? draft.panelSource : undefined;
  const sources = [...definition.sources, ...(pictureSource ? [pictureSource] : [])].filter(
    ({ label }) => label.length <= 100,
  );
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (locked) return;
    if (conflicts.length && !reviewed) {
      setMessage('First choose between your changes and the others, further down.');
      return;
    }
    const controls = controlsInPlace(draft.controls);
    const problem = image.problem() ?? definitionProblem({ definition, project, before: saved, draft, controls });
    if (problem) {
      setMessage(problem);
      return;
    }
    onSave(definitionToSave(definition, draft, controls));
  };
  const count = project?.instances.filter(instance => instance.definitionId === definition.id).length ?? 0;
  return (
    <form
      className="form-page catalog-editor"
      onSubmit={save}
      aria-label={`${definition.manufacturer} ${definition.model}`}
    >
      <p className="catalog-summary k-small">
        {counted(definition.ports.length, 'jack')} · {counted(definition.controls.length, 'control')}. {impact(count)}
      </p>
      <ModuleDetails draft={draft} locked={locked} onChange={change} />
      <PanelsSection
        definition={{ ...definition, ...draft, depthMm: undefined }}
        disabled={locked}
        onChange={({ variants, defaultVariant }) => change({ variants, defaultVariant })}
        upload={
          image.permission
            ? async file => ({
                path: (await backend().addPicture({ image: file })).path,
                source: { url: '', label: '' },
                permission: image.permission || undefined,
              })
            : null
        }
      />
      <PanelImageSection image={image} draft={draft} locked={locked} />
      <AnchorSection
        definition={definition}
        project={project}
        draft={draft}
        setDraft={setDraft}
        image={image}
        onMessage={setMessage}
        locked={locked}
      />
      <PlaceList
        title="Displays"
        hint="Where the glass sits, from the top left corner of the panel. The 3D view draws glass there."
        item="display"
        fields={[
          ['x', 'Left'],
          ['y', 'Top'],
          ['width', 'Width'],
          ['height', 'Height'],
        ]}
        blank={{ x: 0, y: 0, width: 20, height: 10 }}
        places={draft.screens ?? []}
        onChange={screens => change({ screens })}
        disabled={locked}
      />
      <PlaceList
        title="Screw holes"
        hint="From the top left corner of the panel. The 3D view puts a screw in each."
        item="screw"
        fields={[
          ['x', 'Left'],
          ['y', 'Top'],
        ]}
        blank={{ x: 7.5, y: 3 }}
        places={panelScrews(draft)}
        onChange={screws => change({ screws })}
        disabled={locked}
      />
      <SourcesSection sources={sources} picture={pictureSource} />
      {conflicts.length > 0 && (
        <DraftConflicts
          conflicts={conflicts}
          reviewed={reviewed}
          disabled={locked}
          onTakeTheirs={() => {
            takeIncoming();
            setMessage('Yours are discarded.');
          }}
          onKeepMine={() => {
            keepMine();
            setMessage('Saving replaces the other changes with yours.');
          }}
        />
      )}
      <footer className="form-footer">
        {message ? (
          <p role="alert">{message}</p>
        ) : (
          <p className="k-small">Jacks and controls that are in use cannot be removed.</p>
        )}
        <Button
          submit
          look="main"
          disabled={locked || (drafting && !dirty) || !draft.manufacturer.trim() || !draft.model.trim()}
        >
          {drafting ? 'Keep these changes' : 'Save module'}
        </Button>
      </footer>
    </form>
  );
}
