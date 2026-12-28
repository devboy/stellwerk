import { useEffect } from 'react';
import { loadModules, moduleInFull, useArrivals, useListed } from '../../client/library';
import { Button } from '../../design';
import type { Definition, Instance } from '../../generated/contracts';
import type { RackInView, Workbench } from '../../workbench/api';
import { replaceModule, standsInFor } from '../../model/replaceModule';
import { CopyMissing } from '../../missing/CopyMissing';
import { missingOf } from '../../missing/missingList';

/** What can be done about a module that is not in the library. */
export function MissingModule({
  rack: { project, change },
  openSheet,
  instance,
  definition,
}: {
  rack: RackInView;
  openSheet: Workbench['openSheet'];
  instance: Instance;
  definition: Definition;
}) {
  // A plain panel of an import becomes the module by itself, so nothing is offered in its place.
  const sameWidth = useListed(project.definitions).filter(({ hp }) => !definition.imported && hp === definition.hp);
  useArrivals();
  const wanted = sameWidth.map(({ id }) => id);
  // Without them there is nothing to offer in its place, which the next look tries again.
  useEffect(() => void loadModules(wanted).catch(() => undefined), [wanted.join('\n')]);
  const others = standsInFor(
    project,
    definition,
    wanted.flatMap(id => moduleInFull(project.definitions, id) ?? []),
  ).sort((a, b) => `${a.manufacturer} ${a.model}`.localeCompare(`${b.manufacturer} ${b.model}`));
  if (definition.imported)
    return (
      <section className="missing-module" aria-label="Not in the library yet">
        <p>
          <strong>Not in the library yet.</strong> A plain panel with the size and power from your ModularGrid file. It
          gets its real look by itself once the library has it.
        </p>
        <Button onClick={() => openSheet('library')}>Look in the library</Button>
        <CopyMissing modules={missingOf(project)} />
      </section>
    );
  return (
    <section className="missing-module" aria-label="Not in your library">
      <p>
        <strong>Not in your library.</strong> Until it is, it answers to John Doe: a blank panel with its cables and
        settings kept. Import it and it stands here as before.
      </p>
      <Button icon="edit" onClick={() => openSheet('library:import')}>
        Import the module
      </Button>
      <Button onClick={() => openSheet('library')}>Look in the library</Button>
      {others.map(other => (
        <Button key={other.id} onClick={() => void change(current => replaceModule(current, instance.id, other))}>
          Replace with {other.manufacturer} {other.model}
        </Button>
      ))}
    </section>
  );
}
