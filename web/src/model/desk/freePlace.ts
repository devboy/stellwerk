/** Where a new thing goes: right of the first one, else left of it, else behind or in front, wherever room is. */
import { DESK_GRID, DESK_LIMITS, type Place } from '../../generated/contracts.ts';
import { fitsDesk } from './deskSize.ts';
import { fits, GAP_MM } from './fit.ts';
import { outlineAt, rectAround, sizeOf, type Outline, type Size } from './outline.ts';
import { snapped } from './place.ts';

/** Places along one side, outwards from `from`, as far as any desk reaches. */
function* outwards(from: number, way: 1 | -1) {
  for (let at = from; Math.abs(at) <= DESK_LIMITS.widthMm.max; at += way * DESK_GRID.stepMm) yield at;
}

/** The places a thing is offered, the best one first. */
function* offers(size: Size, first: Outline): Generator<{ x: number; z: number }> {
  const own = rectAround(first),
    { width, depth } = size;
  // Beside the first thing it stands level with its front, where the hands are.
  const level = snapped(own.maxZ - depth / 2);
  for (const x of outwards(snapped(own.maxX + GAP_MM + width / 2, Math.ceil), 1)) yield { x, z: level };
  for (const x of outwards(snapped(own.minX - GAP_MM - width / 2, Math.floor), -1)) yield { x, z: level };
  const behind = snapped(own.minZ - GAP_MM - depth / 2, Math.floor),
    before = snapped(own.maxZ + GAP_MM + depth / 2, Math.ceil);
  for (const out of outwards(0, 1)) {
    if (out > DESK_LIMITS.depthMm.max) return;
    for (const z of [behind - out, before + out])
      for (const aside of outwards(0, 1)) {
        if (aside > DESK_LIMITS.widthMm.max / 2) break;
        yield { x: aside, z };
        if (aside) yield { x: -aside, z };
      }
  }
}

/** `standing` is all that is on the desk, the first thing first. Null when the largest desk has no room left. */
export function freePlace(size: Size, standing: readonly Outline[], turn = 0): Place | null {
  const [first, ...others] = standing;
  if (!first) return { x: 0, z: 0, turn };
  const taken = sizeOf(rectAround(outlineAt(size, { x: 0, z: 0, turn }))),
    firstRect = rectAround(first),
    otherRects = others.map(rectAround),
    // The desk counts from the middle of the first thing, wherever that is.
    centre = (firstRect.minX + firstRect.maxX) / 2;
  for (const at of offers(taken, first)) {
    const place = { ...at, turn },
      outline = outlineAt(size, place);
    if (
      standing.every(other => fits(outline, other)) &&
      fitsDesk(firstRect, [...otherRects, rectAround(outline)], centre)
    )
      return place;
  }
  return null;
}
