import type { Instance } from '../../generated/contracts';
import { tookPanel } from '../lastPanels';
import type { Workbench } from '../../workbench/api';
import { choosePanel } from '../../model/commands';
import { indexProject } from '../../model/projectIndex';
import { Thumbnail } from '../ui/Thumbnail';

/** Which faceplate the module has, each with a small picture. Nothing where there is only one. */
export function PanelChoice({
  workbench: { project, change },
  instance,
}: {
  workbench: Workbench;
  instance: Instance;
}) {
  const options = indexProject(project).panelsOf(instance.id);
  if (!options.length) return null;
  const choose = async (variant: string) => {
    if (await change(current => choosePanel(current, [instance.id], variant)))
      tookPanel(instance.definitionId, variant);
  };
  return (
    <fieldset className="panel-choice">
      <legend className="k-heading">Panel</legend>
      {options.map(({ id, name, look, on }) => (
        <button
          key={id}
          type="button"
          className="panel-choice__one"
          aria-pressed={on}
          onClick={() => {
            if (!on) void choose(id);
          }}
        >
          <Thumbnail definition={look} turned={instance.rotationDeg === 180} />
          <span>{name}</span>
        </button>
      ))}
    </fieldset>
  );
}
