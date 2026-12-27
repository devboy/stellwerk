/**
 * How large the desk is and where it lies: a function of what stands on it alone. It is as wide as their span with room
 * at both ends, and centred under it; behind them it goes as far as they do, and to the front as far as they reach.
 */
import { DESK_LIMITS } from '../../generated/contracts.ts';
import { rectAround, cornersOf, type Outline, type Rect } from './outline.ts';

/** What stays free beside and behind what stands on the desk, and in front of it for a hand. */
const MARGIN = { side: 150, back: 130, front: 160 };
/**
 * What the ends get where the largest desk has it to give, so that what is of the studio can stand beside things and
 * not in front of them.
 */
const ROOMY_SIDE_MM = 400;
/** The first thing keeps this much on each side of it, where lamp, plant and cable holder are. */
const BESIDE_FIRST = 650;
const STEP = 100;

// The slack keeps the last bits of a number from asking for a whole step.
const steps = (mm: number) => Math.ceil(Math.max(0, mm - 1e-6) / STEP) * STEP;

/** What the desk takes under these, however large that is. The first thing sets the least there is. */
function needed(first: Rect, others: readonly Rect[]) {
  const all = rectAround([first, ...others].flatMap(cornersOf)),
    least = {
      width: Math.max(DESK_LIMITS.widthMm.min, first.maxX - first.minX + 2 * BESIDE_FIRST),
      depth: Math.max(DESK_LIMITS.depthMm.min, first.maxZ - first.minZ + MARGIN.back + MARGIN.front),
    };
  const wide = (side: number) => least.width + steps(all.maxX - all.minX + 2 * side - least.width),
    width = Math.max(wide(MARGIN.side), Math.min(wide(ROOMY_SIDE_MM), DESK_LIMITS.widthMm.max)),
    centre = (all.minX + all.maxX) / 2;
  const back = first.minZ - MARGIN.back,
    minZ = back - steps(back - (all.minZ - MARGIN.back)),
    maxZ = back + least.depth + steps(all.maxZ + MARGIN.front - (back + least.depth));
  return { least, centre, width, minZ, maxZ };
}

/** The largest there is; a first thing that needs more than that has it. */
const most = ({ least }: ReturnType<typeof needed>) => ({
  width: Math.max(DESK_LIMITS.widthMm.max, least.width),
  depth: Math.max(DESK_LIMITS.depthMm.max, least.depth),
});

/** Whether the largest desk holds all of this. */
export function fitsDesk(first: Rect, others: readonly Rect[]): boolean {
  const wanted = needed(first, others),
    { width, depth } = most(wanted);
  return wanted.width <= width + 1e-6 && wanted.maxZ - wanted.minZ <= depth + 1e-6;
}

export function deskFor(first: Rect, others: readonly Rect[]): Rect {
  const wanted = needed(first, others),
    largest = most(wanted),
    width = Math.min(wanted.width, largest.width);
  return {
    minX: wanted.centre - width / 2,
    maxX: wanted.centre + width / 2,
    minZ: wanted.minZ,
    maxZ: Math.min(wanted.maxZ, wanted.minZ + largest.depth),
  };
}

/** The first outline is the first thing's. */
function around([first, ...rest]: readonly Outline[]) {
  return [rectAround(first!), rest.map(rectAround)] as const;
}

/** The top of the desk under all that things take of it. */
export const deskUnder = (outlines: readonly Outline[]): Rect => deskFor(...around(outlines));

/** Whether the largest desk holds all of it. */
export const deskHolds = (outlines: readonly Outline[]): boolean => fitsDesk(...around(outlines));
