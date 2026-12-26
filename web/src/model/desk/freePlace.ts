/**
 * Where a new thing goes, so that the desk stays small: beside the first one or in a second row behind what stands
 * there, never where a rack would hide it. Once that is full, gear goes in front of the rack, and then anywhere.
 */
import { DESK_GRID, DESK_LIMITS, type Place } from '../../generated/contracts.ts';
import { fitsDesk } from './deskSize.ts';
import { fits, GAP_MM } from './fit.ts';
import { cornersOf, outlineAt, rectAround, type Outline, type Rect, type Size } from './outline.ts';
import { snapped } from './place.ts';

/** What stands on the desk. Something tall hides what is behind it. */
export type Standing = { outline: Outline; tall: boolean };

/** What stays free around a new thing: a little beside it, and behind it room for plugs. */
const BESIDE_MM = 30,
  BEHIND_MM = 70;
/** Two rows of gear are no deeper than this, counted from the front of the first thing. */
const ROWS_MM = 600;

/** Places along one side, outwards from `from`, as far as any desk reaches. */
function* outwards(from: number, way: 1 | -1) {
  for (let at = from; Math.abs(at) <= DESK_LIMITS.widthMm.max; at += way * DESK_GRID.stepMm) yield at;
}

/** Every place there could be room, the better ones first. */
function* anywhere(size: Size, first: Outline): Generator<{ x: number; z: number }> {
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
    for (const z of [before + out, behind - out])
      for (const aside of outwards(0, 1)) {
        if (aside > DESK_LIMITS.widthMm.max / 2) break;
        yield { x: aside, z };
        if (aside) yield { x: -aside, z };
      }
  }
}

const overlap = (a: Rect, b: Rect) => a.minX < b.maxX && b.minX < a.maxX;
const hides = (front: Rect, back: Rect) => overlap(front, back) && back.maxZ <= front.minZ;
const around = (rects: readonly Rect[]) => rectAround(rects.flatMap(cornersOf));

/** The middles of the rows a thing can stand in: in line with the first and behind what is there, or before the first. */
function rowsBeside(depth: number, tall: boolean, rects: readonly Rect[]) {
  const line = snapped(rects[0]!.maxZ - depth / 2, Math.floor);
  return tall ? [line] : [line, ...rects.map(({ minZ }) => snapped(minZ - BEHIND_MM - depth / 2, Math.floor))];
}
const rowInFront = (depth: number, tall: boolean, [first]: readonly Rect[]) =>
  tall ? [] : [snapped(first!.maxZ + BEHIND_MM + depth / 2, Math.ceil)];

/**
 * The place in one of the rows where all of it together takes the least of the desk. Of two that take the same, the one
 * nearer to the hands, then the one nearer to the middle of the first thing. Racks stay in line.
 */
function compactPlace(
  size: Size,
  tall: boolean,
  standing: readonly Standing[],
  rows: typeof rowsBeside,
  allowed: (outline: Outline) => boolean,
) {
  const rects = standing.map(({ outline }) => rectAround(outline)),
    own = rects[0]!,
    middle = (own.minX + own.maxX) / 2,
    before = around(rects),
    { width, depth } = size;
  const xs = [
    snapped(middle),
    ...rects.flatMap(({ minX, maxX }) => [
      snapped(maxX + BESIDE_MM + width / 2, Math.ceil),
      snapped(minX - BESIDE_MM - width / 2, Math.floor),
      snapped(minX + width / 2, Math.ceil),
      snapped(maxX - width / 2, Math.floor),
    ]),
  ];
  const back = Math.min(own.minZ, own.maxZ - ROWS_MM);

  let best: { x: number; z: number; cost: readonly number[] } | null = null;
  for (const z of new Set(rows(depth, tall, rects)))
    for (const x of new Set(xs)) {
      const outline = outlineAt(size, { x, z }),
        rect = rectAround(outline),
        after = around([before, rect]);
      const cost = [
        after.maxX - after.minX - (before.maxX - before.minX) + (after.maxZ - after.minZ) - (before.maxZ - before.minZ),
        -z - depth / 2,
        Math.abs(x - middle),
      ];
      if (rect.minZ < back || (best && !less(cost, best.cost))) continue;
      const wide = outlineAt({ width: width + 2 * BESIDE_MM, depth: depth + 2 * BEHIND_MM }, { x, z });
      const seen = standing.every(
        (other, index) =>
          fits(wide, other.outline, 0) &&
          !(other.tall && hides(rects[index]!, rect)) &&
          !(tall && hides(rect, rects[index]!)),
      );
      if (seen && allowed(outline)) best = { x, z, cost };
    }
  return best && { x: best.x, z: best.z };
}

const less = (a: readonly number[], b: readonly number[]) => {
  const at = a.findIndex((value, index) => Math.abs(value - b[index]!) > 1e-6);
  return at >= 0 && a[at]! < b[at]!;
};

/** `standing` is all that is on the desk, the first thing first. Null when the largest desk has no room left. */
export function freePlace(size: Size, tall: boolean, standing: readonly Standing[]): Place | null {
  const [first, ...others] = standing.map(({ outline }) => outline);
  if (!first) return { x: 0, z: 0 };
  const firstRect = rectAround(first),
    otherRects = others.map(rectAround),
    // The desk counts from the middle of the first thing, wherever that is.
    centre = (firstRect.minX + firstRect.maxX) / 2;
  const onDesk = (outline: Outline) => fitsDesk(firstRect, [...otherRects, rectAround(outline)], centre);
  for (const rows of [rowsBeside, rowInFront]) {
    const place = compactPlace(size, tall, standing, rows, onDesk);
    if (place) return place;
  }
  for (const at of anywhere(size, first)) {
    const outline = outlineAt(size, at);
    if (standing.every(other => fits(outline, other.outline)) && onDesk(outline)) return at;
  }
  return null;
}
