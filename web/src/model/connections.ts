import type { Connection, Endpoint, Port, Project } from '../generated/contracts.ts';
import { equalEndpoints, indexProject } from './projectIndex.ts';
import { jackStack, joinedOutputs } from './stacks.ts';

/** A cable seen from one of its ends. */
export type CableAtJack = { cable: Connection; side: 'from' | 'to'; other: Endpoint };
/** A jack in use with its cables, top of the stack first. */
export type PatchedJack = { endpoint: Endpoint; port: Port; cables: CableAtJack[]; joinedOutputs: boolean };
export type ModuleConnections = { inputs: PatchedJack[]; outputs: PatchedJack[]; free: Port[] };

/** Sorts the jacks of a module by whether signals come in or go out there, or whether nothing is plugged in. */
export function moduleConnections(project: Project, instanceId: string): ModuleConnections {
  const { definitionOf } = indexProject(project);
  const ports = definitionOf(instanceId)?.ports ?? [];
  const joined = joinedOutputs(project);
  const result: ModuleConnections = { inputs: [], outputs: [], free: [] };
  for (const port of ports) {
    const endpoint = { instanceId, portId: port.id };
    const cables = jackStack(project, endpoint)
      .map((cable): CableAtJack =>
        equalEndpoints(cable.from, endpoint)
          ? { cable, side: 'from', other: cable.to }
          : { cable, side: 'to', other: cable.from },
      )
      .reverse();
    if (!cables.length) {
      result.free.push(port);
      continue;
    }
    // Mults and jacks without a known direction go by what is plugged in.
    const output = port.direction === 'out' || (port.direction !== 'in' && cables.some(({ side }) => side === 'from'));
    result[output ? 'outputs' : 'inputs'].push({ endpoint, port, cables, joinedOutputs: joined(endpoint) });
  }
  return result;
}

/** The cables that have both ends on the given modules. */
export function cablesBetween(project: Project, instanceIds: readonly string[]): Connection[] {
  return project.patch.connections.filter(
    ({ from, to }) => instanceIds.includes(from.instanceId) && instanceIds.includes(to.instanceId),
  );
}
