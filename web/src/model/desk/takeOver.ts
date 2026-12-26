import { SPEAKERS, type Desk, type DeskOp } from '../../generated/contracts.ts';

/**
 * The steps that make one's own desk out of somebody else's, on a desk with nothing on it. `racks` has the racks here by
 * what that desk calls them; one that was not taken along is left out, with its cables.
 */
export function takeOver({ name, size, things, cables }: Desk, racks: ReadonlyMap<string, string>): DeskOp[] {
  const taken = things.flatMap(thing => {
    if (thing.rack === undefined) return [thing];
    const rack = racks.get(thing.rack);
    return rack === undefined ? [] : [{ ...thing, rack }];
  });
  const here = new Set([SPEAKERS, ...taken.map(({ id }) => id)]);
  return [
    ...(name ? [{ rename: { name } }] : []),
    ...(size ? [{ resize: { size } }] : []),
    ...taken.map(thing => ({ put: { thing } })),
    ...cables
      .filter(({ from, to }) => here.has(from.thing) && here.has(to.thing))
      .map(cable => ({ connect: { cable } })),
  ];
}
