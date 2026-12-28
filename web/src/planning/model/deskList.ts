/** How the list of desks and racks is put together: desks first, each with its racks, then the racks on none of them. */
import type { Desk, PlanningWorkspace, RackVersion } from '../../generated/contracts.ts';
import { deskInSight } from '../../model/desk/inSight.ts';
import { goesByItself } from '../../model/desk/leftDesk.ts';
import { rackFamilies } from './racks.ts';
import { deletedOnes, versions } from './workspace.ts';

/** A rack as the list has it. `inset` sets a variation under the rack it is a variation of. */
export type ListedRack = { version: RackVersion; inset: boolean };
/** A desk as it is seen, with its racks in the order they stand on it. */
export type ListedDesk = { desk: Desk; racks: RackVersion[] };

/**
 * A desk is listed by itself if it has a name, or holds more than one thing, or devices and no rack; a rack alone on a
 * desk without a name stands for it. Deleted racks count for nothing.
 */
export function listDesks(
  desks: readonly Desk[],
  list: PlanningWorkspace,
): { desks: ListedDesk[]; others: ListedRack[] } {
  const there = new Map(versions(list).map(version => [version.id, version])),
    deleted = new Set(deletedOnes(list).versions.map(({ id }) => id));
  const listed = desks.flatMap(kept => {
    const desk = deskInSight(kept, deleted),
      racks = desk.things.flatMap(({ rack }) => (rack && there.get(rack)) || []),
      devices = desk.things.filter(({ gear }) => gear).length,
      byItself = racks.length + devices > 1 || (devices > 0 && !racks.length && goesByItself(kept, list.versions));
    return desk.name || byItself ? [{ desk, racks }] : [];
  });
  const placed = new Set(listed.flatMap(({ racks }) => racks.map(({ id }) => id)));
  const others = rackFamilies(list).flatMap(({ rack, variations }) => [
    ...(placed.has(rack.id) ? [] : [{ version: rack, inset: false }]),
    ...variations.flatMap(version => (placed.has(version.id) ? [] : [{ version, inset: !placed.has(rack.id) }])),
  ]);
  return { desks: listed, others };
}
