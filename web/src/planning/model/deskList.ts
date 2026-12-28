/** How the list of desks and racks is put together: desks first, each with its racks, then the racks on none of them. */
import type { Desk, RackVersion } from '../../generated/contracts.ts';
import type { RackFamily } from './racks.ts';

/** A rack as the list has it. `inset` sets a variation under the rack it is a variation of. */
export type ListedRack = { version: RackVersion; inset: boolean };
export type ListedDesk = { desk: Desk; racks: RackVersion[] };

/**
 * A desk is listed by itself if it has a name, or holds more than one thing, or devices and no rack at all; a rack
 * alone on a desk without a name stands for it. `families` are the racks there are, without the deleted ones.
 */
export function listDesks(
  desks: readonly Desk[],
  families: readonly RackFamily[],
): { desks: ListedDesk[]; others: ListedRack[] } {
  const versions = new Map(
    families.flatMap(family => [family.rack, ...family.variations].map(v => [v.id, v] as const)),
  );
  const listed = desks.flatMap(desk => {
    const racks = desk.things.flatMap(({ rack }) => (rack && versions.get(rack)) || []),
      devices = desk.things.filter(({ gear }) => gear).length,
      // One that names a deleted rack and no other comes back with that rack, so it is not listed by its devices.
      byItself = racks.length + devices > 1 || (devices > 0 && !desk.things.some(({ rack }) => rack));
    return desk.name || byItself ? [{ desk, racks }] : [];
  });
  const placed = new Set(listed.flatMap(({ racks }) => racks.map(({ id }) => id)));
  const others = families.flatMap(({ rack, variations }) => [
    ...(placed.has(rack.id) ? [] : [{ version: rack, inset: false }]),
    ...variations.flatMap(version => (placed.has(version.id) ? [] : [{ version, inset: !placed.has(rack.id) }])),
  ]);
  return { desks: listed, others };
}
