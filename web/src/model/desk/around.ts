/** What stands around the rack at hand, as far as its cables reach. */
import type { DeskCable, Thing } from '../../generated/contracts.ts';
import type { DeskParts } from './cables.ts';

export type Around = {
  /** The thing that is the rack at hand. */
  thing: string;
  things: readonly Thing[];
  cables: readonly DeskCable[];
  parts: DeskParts;
  /** What a thing is called, or undefined if it is not there to see. */
  nameOf(thing: string): string | undefined;
};

/** The desk's cables with an end in the rack at hand. */
export const cablesAt = (around: Around | null): readonly DeskCable[] =>
  around?.cables.filter(({ from, to }) => from.thing === around.thing || to.thing === around.thing) ?? [];
