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
import { middleOf, outlineAt, rectAround, type Outline, type Rect } from '../model/desk/outline.ts';
import { snapped } from '../model/desk/place.ts';
import { studioId } from '../views/desk.ts';
import { inSteps, outlinesOf, type Standing } from './layout.ts';

export const STUDIO_KINDS = Object.keys(STUDIO_NAMES) as StudioDecor[];

export type StudioStanding = Standing & {
  studio: StudioDecor;
  /** The desk says where it is. */
  placed: boolean;
};

/** Every one that is on the desk, where the desk says or at its starting place. */
export function studioStanding(standing: readonly Standing[], kept: readonly StudioThing[]): StudioStanding[] {
  if (!standing.length) return [];
  const outlines = standing.flatMap(outlinesOf),
    desk = deskUnder(outlines),
    rects = outlines.map(rectAround),
    centre = middleOf(desk).x,
    set = studioSet(kept);
  const corners = lampAndPlant(desk, rects, set),
    where = { ...corners, ...smallThings(desk, rects, corners, centre, set) };
  const studio: StudioStanding[] = STUDIO_KINDS.flatMap(kind => {
    const at = where[kind],
      mine = kept.find(item => item.kind === kind);
    // One that found no room on the desk stands on the floor, and is not on the desk to be taken.
    if (!at?.onDesk) return [];
    const { width, depth } = STUDIO_SIZE[kind],
      turn = mine?.place?.turn,
      place: Place = { x: snapped(at.x), z: snapped(at.z), ...(turn !== undefined && { turn }) };
    return [
      {
        thing: { id: studioId(kind), place: inSteps(place) },
        name: STUDIO_NAMES[kind],
        size: { width, depth },
        beside: [],
        place,
        studio: kind,
        placed: !!mine?.place,
      },
    ];
  });
  // A module laid on the desk may come to where one of them stands; it is aside for as long as that lies there.
  const lying = standing.flatMap(item => outlinesOf(item).slice(1));
  return studio.map(item => {
    if (!outlinesOf(item).some(own => lying.some(module => !fits(own, module, 0)))) return item;
    const others = studio.filter(other => other !== item).flatMap(outlinesOf),
      aside = nearestFree(item, desk, [...outlines, ...others]);
    return aside ? { ...item, place: aside } : item;
  });
}

/** What the views are to draw: every one where it is, and which are off. */
export const arrangement = (studio: readonly StudioStanding[], kept: readonly StudioThing[]): StudioThing[] => [
  ...kept.filter(item => item.off),
  ...studio.map(item => ({ kind: item.studio, place: item.thing.place })),
];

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

const within = (outline: Outline, { minX, maxX, minZ, maxZ }: Rect) =>
  outline.every(({ x, z }) => x >= minX && x <= maxX && z >= minZ && z <= maxZ);

/** The free place on the desk nearest to where it stands. The desk does not grow for what is of the studio. */
function nearestFree(item: StudioStanding, surface: Rect, taken: readonly Outline[]): Place | null {
  for (const at of around(item.place)) {
    const outline = outlineAt(item.size, { ...item.place, ...at });
    if (within(outline, surface) && taken.every(other => fits(outline, other))) return { ...item.place, ...at };
  }
  return null;
}

/**
 * What a change of the desk does to the studio, as part of the same step; `after` is the racks and gear as they will
 * stand. Every one gets its place written down, and one that something is put on steps aside.
 */
export function givingWay(studio: readonly StudioStanding[], after: readonly Standing[]): DeskOp[] {
  const things = after.flatMap(outlinesOf),
    surface = deskUnder(things),
    now = [...studio];
  return studio.flatMap((item, index) => {
    // Something is put on it, or the desk has moved away from under it.
    const covered = outlinesOf(item).some(own => !within(own, surface) || things.some(other => !fits(own, other, 0)));
    const others = now.filter((_, at) => at !== index).flatMap(outlinesOf),
      aside = covered ? nearestFree(item, surface, [...things, ...others]) : null;
    if (aside) now[index] = { ...item, place: aside };
    return item.placed && !aside ? [] : [{ studio: { kind: item.studio, place: inSteps(aside ?? item.place) } }];
  });
}
