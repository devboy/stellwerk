/** What stands around the rack at hand, as far as its cables reach. */
import type { Desk, DeskCable, DeskTag, Thing } from '../../generated/contracts.ts';
import type { DeskParts } from './cables.ts';

export type Around = {
  /** The thing that is the rack at hand. */
  thing: string;
  things: readonly Thing[];
  cables: readonly DeskCable[];
  /** The tags the cables name. */
  tags: readonly DeskTag[];
  parts: DeskParts;
  /** What a thing is called, or undefined if it is not there to see. */
  nameOf(thing: string): string | undefined;
};

/** The desk's cables with an end in the rack at hand. */
export const cablesAt = (around: Around | null): readonly DeskCable[] =>
  around?.cables.filter(({ from, to }) => from.thing === around.thing || to.thing === around.thing) ?? [];

/** How many cables of these desks end in one of these racks. */
export function cablesInto(desks: readonly Desk[], racks: readonly { id: string }[]): number {
  return desks.reduce((count, { things, cables }) => {
    const theirs = new Set(things.filter(thing => racks.some(({ id }) => id === thing.rack)).map(({ id }) => id));
    return count + cables.filter(({ from, to }) => theirs.has(from.thing) || theirs.has(to.thing)).length;
  }, 0);
}
