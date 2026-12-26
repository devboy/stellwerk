import type { Definition, Project } from '../generated/contracts.ts';

/** The modules that could take the place of a missing one without pulling a cable or losing a setting: same width, same jacks, every written control. */
export function standsInFor(project: Project, missing: Definition): Definition[] {
  const written = project.instances
    .filter(({ definitionId }) => definitionId === missing.id)
    .flatMap(({ values }) => Object.keys(values));
  return project.definitions.filter(
    other =>
      !other.standIn &&
      other.id !== missing.id &&
      other.hp === missing.hp &&
      missing.ports.every(port =>
        other.ports.some(({ id, direction }) => id === port.id && direction === port.direction),
      ) &&
      written.every(id => other.controls.some(control => control.id === id)),
  );
}

export function replaceModule(project: Project, instanceId: string, definitionId: string): Project {
  return {
    ...project,
    instances: project.instances.map(instance =>
      instance.id === instanceId ? { ...instance, definitionId, variant: undefined } : instance,
    ),
  };
}
