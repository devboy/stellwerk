/** The desk before there is one, and what the desk of a rack is called once it is kept. */
import { DESK_FORMAT, type Desk } from '../../generated/contracts.ts';

/** A desk before anything is put on it. */
export const emptyDesk = (id: string): Desk => ({ format: DESK_FORMAT, id, things: [], cables: [] });

const MAX_ID = 64;

/**
 * The desk a rack stands on, or else the one that is to come into being for it: the first of on-<rack>, on-<rack>-2, …
 * under which nothing is kept. So two windows make the same one, and the desk a rack was taken off stays as it is.
 */
export function ownDeskId(rack: string, kept: readonly Desk[]): string {
  const standing = kept.find(desk => desk.things.some(thing => thing.rack === rack));
  if (standing) return standing.id;
  for (let count = 1; ; count++) {
    const suffix = count > 1 ? `-${count}` : '',
      id = `on-${rack}`.slice(0, MAX_ID - suffix.length) + suffix;
    if (!kept.some(desk => desk.id === id && desk.things.length)) return id;
  }
}

/** A rack alone, as a desk: its one thing is called like the rack, so that nothing changes its name once it is kept. */
export const deskOfOne = (rack: string): Desk => ({
  ...emptyDesk(ownDeskId(rack, [])),
  things: [{ id: rack, rack, place: { x: 0, z: 0 } }],
});
