import type { Definition, Project } from '../generated/contracts.ts';
import { withDefinitions } from './commands.ts';
import { formatOf } from './rowFormat.ts';

/**
 * The modules that could take the place of a missing one without pulling a cable or losing a setting: same width and
 * height, same jacks, every written control. `candidates` have to be in full.
 */
export function standsInFor(project: Project, missing: Definition, candidates: readonly Definition[]): Definition[] {
  const written = project.instances
    .filter(({ definitionId }) => definitionId === missing.id)
    .flatMap(({ values }) => Object.keys(values));
  return candidates.filter(
    other =>
      !other.standIn &&
      other.id !== missing.id &&
      other.hp === missing.hp &&
      formatOf(other) === formatOf(missing) &&
      missing.ports.every(port =>
        other.ports.some(({ id, direction }) => id === port.id && direction === port.direction),
      ) &&
      written.every(id => other.controls.some(control => control.id === id)),
  );
}

export function replaceModule(project: Project, instanceId: string, module: Definition): Project {
  const held = withDefinitions(project, [module]);
  return {
    ...held,
    instances: held.instances.map(instance =>
      instance.id === instanceId ? { ...instance, definitionId: module.id, variant: undefined } : instance,
    ),
  };
}
