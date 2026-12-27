/**
 * What of the studio stands on a desk: objects with their own places beside racks and gear, which they give way to and
 * never stand in the way of. A desk that says nothing of one has it at its starting place, which is written down with
 * the first change that could move it.
 */
import { DESK_GRID, DESK_LIMITS, type DeskOp, type Place, type StudioThing } from '../generated/contracts.ts';
import { lampAndPlant, smallThings, STUDIO_NAMES, STUDIO_SIZE, type StudioDecor } from '../model/desk/decor.ts';
import { studioSet } from '../model/desk/decor.ts';
import { deskUnder } from '../model/desk/deskSize.ts';
import { fits } from '../model/desk/fit.ts';
import {
  cornersOf,
  middleOf,
  outlineAt,
  outlinesAt,
  rectAround,
  type Outline,
  type Rect,
  type Size,
} from '../model/desk/outline.ts';
import { snapped } from '../model/desk/place.ts';
import { studioId } from '../views/desk.ts';
import { inSteps, outlinesOf, type Standing } from './layout.ts';

export const STUDIO_KINDS = Object.keys(STUDIO_NAMES) as StudioDecor[];

export type StudioStanding = Standing & {
  studio: StudioDecor;
  /** The desk says where it is. */
  placed: boolean;
  /** It can't be where the desk says, and stands somewhere else for now. */
  moved: boolean;
};

/** How far the holder of the cables hangs out from the left side of the first rack. */
const HOLDER_MM = 130;

/** Where that holder is: nothing of the studio stands there, though it is no thing of the desk. */
function holderRoom(standing: readonly Standing[]): Outline[] {
  const rack = standing.find(item => item.thing.rack);
  if (!rack) return [];
  const { width, depth } = rack.size,
    strip = { id: 'holder', minX: -width / 2 - HOLDER_MM, maxX: -width / 2, minZ: -depth / 2, maxZ: depth / 2 };
  return outlinesAt({ size: rack.size, beside: [strip] }, rack.place).slice(1);
}

/** How far beside its front a thing is still in the way of seeing it. */
const VIEW_MM = 80;

/**
 * The strip before each rack and device, up to the front of the desk. One sits there, so no place that is chosen for a
 * thing of the studio is in it; what the user puts there by hand stays.
 */
const fronts = (standing: readonly Standing[], desk: Rect): Outline[] =>
  standing.map(item => {
    const { minX, maxX, maxZ } = rectAround(outlinesOf(item)[0]!);
    return cornersOf({ minX: minX - VIEW_MM, maxX: maxX + VIEW_MM, minZ: maxZ, maxZ: desk.maxZ });
  });

/** What each of them keeps from the edges of the desk. */
const EDGE_MM = 20;

/** Whether all of it is on the desk that racks and gear make. */
export const onDesk = (item: Standing, standing: readonly Standing[]) =>
  within(outlinesOf(item)[0]!, deskUnder(standing.flatMap(outlinesOf)));

/**
 * Every one that is on, wholly on the desk: where the desk says, else at its starting place, and on the nearest free
 * place where the desk has moved from under that or something lies there. The desk fits itself to racks and gear alone.
 */
export function studioStanding(standing: readonly Standing[], kept: readonly StudioThing[]): StudioStanding[] {
  if (!standing.length) return [];
  const outlines = standing.flatMap(outlinesOf),
    desk = deskUnder(outlines),
    rects = outlines.map(rectAround),
    set = studioSet(kept);
  const corners = lampAndPlant(desk, rects, set),
    where = { ...corners, ...smallThings(desk, rects, corners, middleOf(desk).x, set) };
  const surface = insetBy(desk, EDGE_MM),
    taken = [...outlines, ...holderRoom(standing)],
    views = fronts(standing, desk),
    studio: StudioStanding[] = [];
  for (const kind of STUDIO_KINDS) {
    const at = where[kind],
      mine = kept.find(item => item.kind === kind);
    if (!at) continue;
    const { width, depth } = STUDIO_SIZE[kind],
      turn = mine?.place?.turn,
      wanted: Place = { x: snapped(at.x), z: snapped(at.z), ...(turn !== undefined && { turn }) },
      size = { width, depth };
    const own = outlineAt(size, wanted),
      clear = (others: readonly Outline[]) => others.every(other => fits(own, other, 0)),
      // What the desk says is a place; one that is chosen here keeps the view and the edge as well.
      stays = mine?.place
        ? within(own, desk) && clear(taken)
        : at.onDesk && within(own, surface) && clear([...taken, ...views]),
      place = stays ? wanted : nearestFree(size, wanted, surface, [...taken, ...views]);
    // Only a desk with no room left on it keeps one off.
    if (!place) continue;
    taken.push(outlineAt(size, place));
    studio.push({
      thing: { id: studioId(kind), place: inSteps(place) },
      name: STUDIO_NAMES[kind],
      size,
      beside: [],
      place,
      studio: kind,
      placed: !!mine?.place,
      moved: !!mine?.place && !stays,
    });
  }
  return studio;
}

/** What the views are to draw: every one where it is, and which are off. */
export const arrangement = (studio: readonly StudioStanding[], kept: readonly StudioThing[]): StudioThing[] =>
  STUDIO_KINDS.map(kind => {
    const item = studio.find(found => found.studio === kind);
    // One the desk has no room for is left out of the picture, not put where it would be in the way.
    return item && !kept.some(said => said.kind === kind && said.off)
      ? { kind, place: item.thing.place }
      : { kind, off: true };
  });

/** Places on the grid around one, nearer rings first, as far as the largest desk reaches. */
function* around({ x, z }: Place) {
  const step = DESK_GRID.stepMm;
  for (let ring = step; ring <= DESK_LIMITS.widthMm.max; ring += step) {
    const found: Place[] = [];
    for (let at = -ring; at <= ring; at += step) found.push({ x: x + at, z: z - ring }, { x: x + at, z: z + ring });
    for (let at = step - ring; at < ring; at += step)
      found.push({ x: x - ring, z: z + at }, { x: x + ring, z: z + at });
    yield* found.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
}

const insetBy = ({ minX, maxX, minZ, maxZ }: Rect, by: number): Rect => ({
  minX: minX + by,
  maxX: maxX - by,
  minZ: minZ + by,
  maxZ: maxZ - by,
});

const within = (outline: Outline, { minX, maxX, minZ, maxZ }: Rect) =>
  outline.every(({ x, z }) => x >= minX && x <= maxX && z >= minZ && z <= maxZ);

/** The free place nearest to the wanted one. */
function nearestFree(size: Size, wanted: Place, surface: Rect, taken: readonly Outline[]): Place | null {
  for (const at of around(wanted)) {
    const outline = outlineAt(size, { ...wanted, ...at });
    if (within(outline, surface) && taken.every(other => fits(outline, other))) return { ...wanted, ...at };
  }
  return null;
}

/**
 * What a change of the desk does to the studio, as part of the same step; `after` is the racks and gear as they will
 * stand. Every one gets its place written down, and one that something is put on steps aside.
 */
export function givingWay(studio: readonly StudioStanding[], after: readonly Standing[]): DeskOp[] {
  const own = after.flatMap(outlinesOf),
    desk = deskUnder(own),
    things = [...own, ...holderRoom(after)],
    views = fronts(after, desk),
    now = [...studio];
  return studio.flatMap((item, index) => {
    // Something is put on it, or the desk has moved away from under it.
    const covered = outlinesOf(item).some(
      own => !within(own, desk) || [...things, ...(item.placed ? [] : views)].some(other => !fits(own, other, 0)),
    );
    const others = now.filter((_, at) => at !== index).flatMap(outlinesOf),
      aside = covered
        ? nearestFree(item.size, item.place, insetBy(desk, EDGE_MM), [...things, ...views, ...others])
        : null;
    if (aside) now[index] = { ...item, place: aside };
    return item.placed && !item.moved && !aside
      ? []
      : [{ studio: { kind: item.studio, place: inSteps(aside ?? item.place) } }];
  });
}
