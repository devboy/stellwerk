/**
 * How large the desk is. It comes from what stands on it; the first thing never moves, so the desk grows away from it,
 * each side by itself.
 */
import { DESK_LIMITS, type DeskSize } from '../../generated/contracts.ts';
import { rectAround, cornersOf, type Rect } from './outline.ts';

/** What stays free beside and behind what stands on the desk, and in front of it for a hand. */
const MARGIN = { side: 150, back: 130, front: 160 };
/** The first thing keeps this much on each side of it, where lamp, plant and cable holder are. */
const BESIDE_FIRST = 650;
const STEP = 100;

/** The desk as the first thing alone asks for it. `centre` is where the desk has its middle, from left to right. */
function deskAlone(first: Rect, centre: number): Rect {
  const half = Math.max(DESK_LIMITS.widthMm.min / 2, Math.max(centre - first.minX, first.maxX - centre) + BESIDE_FIRST),
    minZ = first.minZ - MARGIN.back;
  const depth = Math.max(DESK_LIMITS.depthMm.min, first.maxZ - first.minZ + MARGIN.back + MARGIN.front);
  return { minX: centre - half, maxX: centre + half, minZ, maxZ: minZ + depth };
}

// The slack keeps the last bits of a number from asking for a whole step.
const steps = (mm: number) => Math.ceil(Math.max(0, mm - 1e-6) / STEP) * STEP;

function needed(alone: Rect, others: readonly Rect[]): Rect {
  if (!others.length) return alone;
  const all = rectAround(others.flatMap(cornersOf));
  return {
    minX: alone.minX - steps(alone.minX - (all.minX - MARGIN.side)),
    maxX: alone.maxX + steps(all.maxX + MARGIN.side - alone.maxX),
    minZ: alone.minZ - steps(alone.minZ - (all.minZ - MARGIN.back)),
    maxZ: alone.maxZ + steps(all.maxZ + MARGIN.front - alone.maxZ),
  };
}

/** How far a side reaches beyond the largest desk; a first thing that needs more than that has it. */
const excess = (length: number, alone: number, most: number) => Math.max(0, length - Math.max(most, alone));

function over(desk: Rect, alone: Rect) {
  return {
    width: excess(desk.maxX - desk.minX, alone.maxX - alone.minX, DESK_LIMITS.widthMm.max),
    depth: excess(desk.maxZ - desk.minZ, alone.maxZ - alone.minZ, DESK_LIMITS.depthMm.max),
  };
}

/** Whether the largest desk holds all of this. */
export function fitsDesk(first: Rect, others: readonly Rect[], centre = 0): boolean {
  const alone = deskAlone(first, centre),
    { width, depth } = over(needed(alone, others), alone);
  return !width && !depth;
}

export function deskFor(first: Rect, others: readonly Rect[], centre = 0): Rect {
  const alone = deskAlone(first, centre),
    desk = needed(alone, others),
    { width, depth } = over(desk, alone);
  // Too much is taken off the right and the front first, as far as they have grown.
  const right = Math.min(width, desk.maxX - alone.maxX),
    front = Math.min(depth, desk.maxZ - alone.maxZ);
  return {
    minX: desk.minX + (width - right),
    maxX: desk.maxX - right,
    minZ: desk.minZ + (depth - front),
    maxZ: desk.maxZ - front,
  };
}

/**
 * The desk under what stands on it: of the size that was set, with the first thing in the middle and its room behind, or
 * else as large as its things need.
 */
export function deskUnder(first: Rect, others: readonly Rect[], size: DeskSize | null): Rect {
  const centre = (first.minX + first.maxX) / 2;
  if (!size) return deskFor(first, others, centre);
  const minZ = first.minZ - MARGIN.back;
  return { minX: centre - size.widthMm / 2, maxX: centre + size.widthMm / 2, minZ, maxZ: minZ + size.depthMm };
}
