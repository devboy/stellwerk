/** Plain panels of an imported rack turn into the modules once the library has them. */
import type { Project, Upgrade } from '../../generated/contracts.ts';

export const awaitsModules = ({ definitions }: Project) => definitions.some(d => d.standIn && d.imported);

/** Same places, same settings; only the panel is the real one. */
export function upgraded(project: Project, upgrades: readonly Upgrade[]): Project {
  const byStandIn = new Map(upgrades.map(upgrade => [upgrade.standInId, upgrade]));
  if (!project.definitions.some(d => byStandIn.has(d.id))) return project;
  const kept = project.definitions.filter(d => !byStandIn.has(d.id)),
    known = new Set(kept.map(d => d.id));
  const added = [...new Map(upgrades.map(({ definition }) => [definition.id, definition])).values()].filter(
    d => !known.has(d.id),
  );
  return {
    ...project,
    definitions: [...kept, ...added],
    instances: project.instances.map(instance => {
      const upgrade = byStandIn.get(instance.definitionId);
      if (!upgrade) return instance;
      const { variant: _, ...rest } = instance;
      return { ...rest, definitionId: upgrade.definition.id, ...(upgrade.variant && { variant: upgrade.variant }) };
    }),
  };
}
