import type { Definition, Instance, Project } from '../../generated/contracts';
import { moduleConnections, type CableAtJack, type PatchedJack } from '../../model/connections';
import type { Names } from '../../model/names';
import { panelPoint } from '../../hardware/panelPoint';

/** One cable at a jack of the module in focus, and what it is called at both ends. */
export type JackLine = {
  key: string;
  jack: PatchedJack;
  at: CableAtJack;
  name: string;
  far: { module: string; jack: string };
  xMm: number;
  yMm: number;
};

export function jackLines(project: Project, instance: Instance, definition: Definition, names: Names): JackLine[] {
  const { inputs, outputs } = moduleConnections(project, instance.id);
  return [...inputs, ...outputs]
    .flatMap(jack =>
      jack.cables.map(at => ({
        key: `${at.cable.id}:${at.side}`,
        jack,
        at,
        name: names.jack(jack.endpoint),
        far: { module: names.module(at.other.instanceId), jack: names.jack(at.other) },
        ...panelPoint(instance, definition, jack.port),
      })),
    )
    .sort((a, b) => a.yMm - b.yMm);
}
