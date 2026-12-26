import { Button } from '../../design';
import type { Definition, Instance } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import { replaceModule, standsInFor } from '../../model/replaceModule';

/** What can be done about a module that is not in the library. */
export function MissingModule({
  workbench: { project, change, openSheet },
  instance,
  definition,
}: {
  workbench: Workbench;
  instance: Instance;
  definition: Definition;
}) {
  if (definition.imported)
    return (
      <section className="missing-module" aria-label="Not in the library yet">
        <p>
          <strong>Not in the library yet.</strong> A plain panel with the size and power from your ModularGrid file. It
          gets its real look by itself once the library has it.
        </p>
        <Button onClick={() => openSheet('library')}>Look in the library</Button>
      </section>
    );
  const others = standsInFor(project, definition);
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
        <Button key={other.id} onClick={() => void change(current => replaceModule(current, instance.id, other.id))}>
          Replace with {other.manufacturer} {other.model}
        </Button>
      ))}
    </section>
  );
}
