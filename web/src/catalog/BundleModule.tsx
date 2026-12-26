import { SelectField } from '../design';
import type { BundlePreview, Project } from '../generated/contracts';
import { counted } from '../model/counted';
import { freeID } from '../model/libraryDraft';
import { inUse } from './inUse';
import type { BundleImportState } from './useBundleImport';

type Props = { entry: BundlePreview['definitions'][number]; project: Project; state: BundleImportState };

/** One module of a module file, and what to do with it. */
export function BundleModule({ entry: { definition, assets }, project, state }: Props) {
  const { id, manufacturer, model, hp, ports, controls } = definition;
  const choice = state.choices[id] ?? { mode: 'create' as const };
  const lost = state.lost(definition),
    bytes = assets.reduce((sum, asset) => sum + asset.sizeBytes, 0);
  const switchTo = (mode: string) =>
    state.decide(
      id,
      mode === 'create'
        ? { mode: 'create', targetId: choice.mode === 'create' ? choice.targetId : freeID(id, project.definitions) }
        : { mode: 'update' },
    );
  return (
    <article className="form-group">
      <div>
        <h4>
          {manufacturer} {model}
        </h4>
        <p className="k-small">
          {hp} HP · {counted(ports.length, 'jack')} · {counted(controls.length, 'control')} ·{' '}
          {counted(assets.length, 'picture')}
          {bytes > 0 && `, ${Math.max(1, Math.round(bytes / 1024))} KB`}
        </p>
      </div>
      <div className="form-fields">
        <SelectField label="Bring it in" value={choice.mode} onChange={switchTo}>
          <option value="create">As a new module</option>
          <option value="update">In place of one you have…</option>
        </SelectField>
        {choice.mode === 'update' && (
          <SelectField
            label="Which one"
            value={choice.targetId ?? ''}
            onChange={targetId => state.decide(id, { mode: 'update', targetId })}
          >
            <option value="">Choose a module</option>
            {project.definitions.map(target => (
              <option key={target.id} value={target.id}>
                {target.manufacturer} {target.model}
              </option>
            ))}
          </SelectField>
        )}
      </div>
      {state.collisions.has(id) && choice.mode === 'create' && (
        <p className="k-small" role="status">
          You already have this module. The new one is added beside it unless you put it in its place.
        </p>
      )}
      {(lost.ports.length > 0 || lost.controls.length > 0) && (
        <p className="library-blocker" role="alert">
          It cannot take that one’s place: it lacks jacks or controls that are in use (
          {inUse([...lost.ports, ...lost.controls])}). Add it as a new module instead.
        </p>
      )}
    </article>
  );
}
