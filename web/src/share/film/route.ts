/** What a film that follows a signal goes along: cable after cable, with what is said and kept sharp at each. */
import type { Vector3 } from 'three';
import type { Endpoint, Project } from '../../generated/contracts.ts';
import { jackName } from '../../model/jackName.ts';
import { createNames } from '../../model/names.ts';
import { indexProject } from '../../model/projectIndex.ts';
import type { LentScene } from '../../rack3d/lentScene.ts';
import { facesOf } from '../studio/subjects.ts';
import { longestPath, stationsOf } from './signalPath.ts';

export type Leg = {
  /** The id of its cable's puppet. */
  id: string;
  color?: string;
  title: string;
  detail: string;
  /** What has to be sharp while the signal is on this leg, beside what always is. */
  faces: readonly Vector3[];
};

/** Along the longest way through the rack, from module to module. */
export function rackRoute(scene: LentScene, project: Project, among: ReadonlySet<string> | null, most: number): Leg[] {
  const { placements, definitionOf } = indexProject(project),
    names = createNames(project),
    puppets = scene.cables();
  const jackOf = ({ instanceId, portId }: Endpoint) => jackName(definitionOf(instanceId), portId);
  return stationsOf(
    longestPath(project, among).filter(({ id }) => puppets.has(id)),
    most,
    id => placements.has(id),
  ).map(({ id, color, from, to }) => ({
    id,
    color,
    title: `${names.module(from.instanceId)} → ${names.module(to.instanceId)}`,
    detail: `${jackOf(from)} to ${jackOf(to)}`,
    // Modules beside the case are sharp while the signal is on its way there.
    faces: facesOf(
      scene,
      [from.instanceId, to.instanceId].filter(instance => !placements.has(instance)),
    ),
  }));
}

/** Along the longest way over the desk, from thing to thing. Empty where none of these cables joins two things. */
export function deskRoute(scene: LentScene, among: ReadonlySet<string> | null, most: number): Leg[] {
  const table = scene.table();
  if (!table) return [];
  const things = new Map(table.things.map(thing => [thing.id, thing])),
    puppets = scene.cables();
  const connections = table.cables
    .filter(({ id, from, to }) => from !== to && puppets.has(id))
    .map(cable => ({
      ...cable,
      from: { instanceId: cable.from, portId: '' },
      to: { instanceId: cable.to, portId: '' },
    }));
  return longestPath({ patch: { connections } }, among)
    .slice(0, most)
    .map(({ id, color, from, to, names }) => {
      // The speakers are no thing that stands among the others.
      const ends = [from.instanceId, to.instanceId].map(thing => things.get(thing));
      return {
        id,
        color,
        title: ends.map(thing => thing?.name ?? 'Speakers').join(' → '),
        detail: names.join(' to '),
        faces: ends.flatMap(thing => thing?.points ?? []),
      };
    });
}
