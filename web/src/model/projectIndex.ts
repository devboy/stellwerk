import type { Definition, Endpoint, Instance, Placement, Project } from '../generated/contracts.ts';
import type { Placed } from './patched.ts';
import { panelOptions, withPanel, type PanelOption } from './moduleLook.ts';
import { perProject } from './perProject.ts';

function byID<T extends { id: string }>(items: T[]) {
  return new Map(items.map(item => [item.id, item]));
}

/** The one place that looks up modules: whatever draws or measures one gets it with the faceplate it has. */
export const indexProject = perProject((project: Placed) => {
  const definitions = byID(project.definitions),
    instances = byID(project.instances);
  /** What is drawn for a module, whether it is in the project or not yet. */
  const drawn = ({ definitionId, variant }: Pick<Instance, 'definitionId' | 'variant'>): Definition | undefined => {
    const definition = definitions.get(definitionId);
    return definition && withPanel(definition, variant);
  };
  return {
    instances,
    drawn,
    definitionOf: (instanceId: string): Definition | undefined => {
      const instance = instances.get(instanceId);
      return instance && drawn(instance);
    },
    /** The faceplates the module of this instance has to choose from. */
    panelsOf: (instanceId: string): PanelOption[] => {
      const instance = instances.get(instanceId),
        definition = instance && definitions.get(instance.definitionId);
      return definition ? panelOptions(definition, instance.variant) : [];
    },
    placements: new Map(project.case?.placements.map(placement => [placement.instanceId, placement])),
    rows: byID(project.case?.rows ?? []),
    banks: byID(project.case?.banks ?? []),
  };
});

export function getSceneModules(
  project: Project,
): { instance: Instance; definition: Definition; placement?: Placement }[] {
  const { drawn, placements } = indexProject(project);
  return project.instances.flatMap(instance => {
    const definition = drawn(instance);
    return definition ? [{ instance, definition, placement: placements.get(instance.id) }] : [];
  });
}

export function equalEndpoints(a: Endpoint, b: Endpoint) {
  return a.instanceId === b.instanceId && a.portId === b.portId;
}
