import type { Connection, Project } from '../../generated/contracts.ts';

/**
 * The longest way a signal takes through these cables, from where it starts to where it ends. Within a module it may
 * leave from any jack: the project says how modules are wired together, not what happens inside them.
 */
export function longestPath(project: Project, among: ReadonlySet<string> | null): Connection[] {
  const cables = project.patch.connections.filter(({ id }) => !among || among.has(id));
  const leaving = new Map<string, Connection[]>();
  for (const cable of cables)
    leaving.set(cable.from.instanceId, [...(leaving.get(cable.from.instanceId) ?? []), cable]);
  const follow = (cable: Connection, passed: ReadonlySet<string>): Connection[] => {
    const next = (leaving.get(cable.to.instanceId) ?? []).filter(
      ({ id, to }) => !passed.has(id) && !passed.has(to.instanceId),
    );
    const ways = next.map(following => follow(following, new Set([...passed, following.id, following.to.instanceId])));
    return [cable, ...ways.reduce<Connection[]>((longest, way) => (way.length > longest.length ? way : longest), [])];
  };
  return cables
    .map(cable => follow(cable, new Set([cable.id, cable.from.instanceId, cable.to.instanceId])))
    .reduce<Connection[]>((longest, way) => (way.length > longest.length ? way : longest), []);
}

/** The part of a long way that is worth following: as many cables as there is time for, where most of its modules are in the rack. */
export function stationsOf(
  path: readonly Connection[],
  most: number,
  inRack: (instanceId: string) => boolean,
): Connection[] {
  const ends = path.map(({ from, to }) => Number(inRack(from.instanceId)) + Number(inRack(to.instanceId)));
  const worth = (start: number) => ends.slice(start, start + most).reduce((sum, count) => sum + count, 0);
  let best = 0;
  for (let start = 1; start + most <= path.length; start += 1) if (worth(start) > worth(best)) best = start;
  return path.slice(best, best + most);
}
