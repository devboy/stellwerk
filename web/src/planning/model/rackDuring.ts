import type { Connection, Instance, Placement, Project } from '../../generated/contracts.ts';
import { cableKey } from './compareRacks.ts';
import { clearPatch } from './savedPatch.ts';
import type { Step } from './steps.ts';
import { isReal } from '../../model/placement.ts';

/** Where the guide starts for a patch: the rack without cables and without any control set. */
export const unpatched = (project: Project): Project => ({
  ...clearPatch(project),
  instances: project.instances.map(instance =>
    !isReal(instance) || !Object.keys(instance.values).length ? instance : { ...instance, values: {} },
  ),
});

const withMissing = <Item extends { id: string }>(items: readonly Item[], others: readonly Item[]) => {
  const known = new Set(items.map(({ id }) => id));
  return [...items, ...others.filter(({ id }) => !known.has(id))];
};

/**
 * The rack as it stands in front of the user while he is at one step: what is done is done, what comes later is not there
 * yet. The step itself is shown at its place: a cable to plug in is already in, one to pull out is still in.
 */
export function rackDuring(
  before: Project,
  after: Project,
  steps: readonly Step[],
  done: ReadonlySet<string>,
  current: Step,
): Project {
  const reached = steps.filter(({ key }) => done.has(key) || key === current.key),
    leaves = (step: Step) => step.key !== current.key;
  const of = (kind: Step['kind']) => reached.filter(step => step.kind === kind),
    modules = (kind: Step['kind'], only: (step: Step) => boolean = () => true) =>
      new Set(
        of(kind)
          .filter(only)
          .flatMap(({ instanceIds }) => instanceIds),
      );

  const pulled = new Set(
      of('unplug')
        .filter(leaves)
        .map(({ cableId }) => cableId),
    ),
    plugged = new Set(of('plug').map(({ cableId }) => cableId)),
    waiting = new Set(steps.filter(({ kind }) => kind === 'plug').map(({ cableId }) => cableId));
  const stays = new Set(before.patch.connections.map(cableKey));
  // Cables no step mentions are the same before and after; colours may differ, so the new ones are taken.
  const now = after.patch.connections.filter(
      cable => plugged.has(cable.id) || (!waiting.has(cable.id) && stays.has(cableKey(cable))),
    ),
    known = new Set(now.map(({ id }) => id)),
    keys = new Set(now.map(cableKey));
  const still = before.patch.connections.filter(
    (cable: Connection) => !pulled.has(cable.id) && !known.has(cable.id) && !keys.has(cableKey(cable)),
  );
  const connections = [...still, ...now],
    present = new Set(connections.map(({ id }) => id));

  const out = modules('take-out', leaves),
    mounted = modules('put-in'),
    turned = modules('turn'),
    refaced = modules('reface'),
    set = new Set(
      of('set').flatMap(({ controlId, instanceIds }) => (controlId ? [`${instanceIds[0]}.${controlId}`] : [])),
    );
  const goal = new Map(after.case.placements.map(placement => [placement.instanceId, placement])),
    start = new Map(before.case.placements.map(placement => [placement.instanceId, placement]));
  const built = new Map(after.instances.map(instance => [instance.id, instance])),
    instances = withMissing(before.instances, after.instances);
  const placements = instances.flatMap(({ id }): Placement[] => {
    const placement = mounted.has(id) ? goal.get(id) : out.has(id) ? undefined : start.get(id);
    return placement ? [placement] : [];
  });
  const place = new Set(placements.map(({ instanceId }) => instanceId));
  return {
    ...after,
    definitions: withMissing(after.definitions, before.definitions),
    case: { ...after.case, placements },
    patch: {
      connections,
      paths: after.patch.paths.map(path => ({
        ...path,
        connectionIds: path.connectionIds.filter(id => present.has(id)),
      })),
    },
    instances: instances.map((instance): Instance => {
      const goalOf = built.get(instance.id),
        values = { ...instance.values };
      for (const [id, value] of Object.entries(goalOf?.values ?? {}))
        if (set.has(`${instance.id}.${id}`)) values[id] = value;
      const rotationDeg =
        mounted.has(instance.id) || turned.has(instance.id) ? goalOf?.rotationDeg : instance.rotationDeg;
      // A module that is out of its place lies on the desk.
      const status =
        instance.status === 'owned' && !place.has(instance.id)
          ? 'off-rack'
          : mounted.has(instance.id) && goalOf
            ? goalOf.status
            : instance.status;
      const variant = mounted.has(instance.id) || refaced.has(instance.id) ? goalOf?.variant : instance.variant;
      return { ...instance, values, variant, rotationDeg, status };
    }),
  };
}
