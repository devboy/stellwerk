/**
 * What of the studio stands on a desk: objects with their own places beside racks and gear, which they give way to and
 * never stand in the way of. A desk that says nothing of one has it at its starting place, which is written down with
 * the first change that could move it.
 */
import {
  DESK_GRID,
  DESK_LIMITS,
  type DeskOp,
  type Holder,
  type Place,
  type StudioThing,
} from '../../generated/contracts.ts';
import { lampAndPlant, smallThings, studioId, STUDIO_NAMES, STUDIO_SIZE, type StudioDecor } from './decor.ts';
import { studioSet } from './decor.ts';
import { deskUnder } from './deskSize.ts';
import { sightOf } from './sight.ts';
import { fits } from './fit.ts';
import { middleOf, outlineAt, outlinesAt, rectAround, turnedPoint, type Outline, type Rect } from './outline.ts';
import { snapped, yawOf } from './place.ts';
import { inMillimetres, inSteps, outlinesOf, type Standing } from './layout.ts';

export const STUDIO_KINDS = Object.keys(STUDIO_NAMES) as StudioDecor[];

/** The holder of the cables stands on a desk like the small things, or hangs by the first rack, where it always did. */
export const HOLDER = 'holder';
const HOLDER_NAME = 'Cable holder';
/** How far it hangs out from the side of its rack. */
export const HUNG_MM = 130;
/** The room of its stand. */
const STAND = { width: 110, depth: 50, crown: 60 };

export type StudioKind = StudioDecor | typeof HOLDER;

const sizeOfKind = (kind: StudioKind) => (kind === HOLDER ? STAND : STUDIO_SIZE[kind]);

export type StudioStanding = Standing & {
  studio: StudioKind;
  /** The desk says where it is. */
  placed: boolean;
  /** It can't be where the desk says, and stands somewhere else for now. */
  moved: boolean;
  /** It is screwed to the side of a rack, and goes where that goes. */
  hung?: boolean;
};

/** The change of a desk that puts one of them there. */
export const studioOp = (kind: StudioKind, place: Place): DeskOp =>
  kind === HOLDER ? { holder: { stand: place } } : { studio: { kind, place } };

/**
 * The holder while the desk does not say where it stands: at the side of the first rack, or, by one too low to take it,
 * on its post at the left.
 */
function byItsRack(standing: readonly Standing[], holder: Holder | undefined): StudioStanding[] {
  const rack = standing.find(item => item.thing.rack);
  if (!rack || holder?.stand) return [];
  const { width, depth } = rack.size,
    hung = rack.hangs !== false,
    size = { width: HUNG_MM, depth: hung ? depth : STAND.depth },
    out = (hung && holder?.right ? 1 : -1) * (width / 2 + HUNG_MM / 2),
    from = turnedPoint({ x: out, z: hung ? 0 : (depth - size.depth) / 2 }, yawOf(rack.place.turn)),
    place = { x: rack.place.x + from.x, z: rack.place.z + from.z, turn: rack.place.turn };
  return [
    {
      thing: { id: studioId(HOLDER), place: inSteps(place) },
      name: HOLDER_NAME,
      size,
      beside: [],
      place,
      studio: HOLDER,
      placed: false,
      moved: false,
      hung,
    },
  ];
}

/**
 * From where each rack and device is seen. No place chosen for a thing of the studio lets any of it reach in there; what
 * the user puts there by hand stays.
 */
const sights = (standing: readonly Standing[]): Outline[] => standing.map(item => sightOf(outlinesOf(item)[0]!));

/** All the room it takes at any height, around its middle. */
const crownAt = (kind: StudioKind, place: Place): Outline => {
  const across = 2 * sizeOfKind(kind).crown;
  return outlineAt({ width: across, depth: across }, place);
};

/** What each of them keeps from the edges of the desk. */
const EDGE_MM = 20;

/** Whether all of it is on the desk that racks and gear make. */
export const onDesk = (item: Standing, standing: readonly Standing[]) =>
  within(outlinesOf(item)[0]!, deskUnder(standing.flatMap(outlinesOf)));

/**
 * Every one that is on, wholly on the desk: where the desk says, else at its starting place, and on the nearest free
 * place where the desk has moved from under that or something lies there. The desk fits itself to racks and gear alone.
 */
export function studioStanding(
  standing: readonly Standing[],
  kept: readonly StudioThing[],
  holder?: Holder,
): StudioStanding[] {
  if (!standing.length) return [];
  const outlines = standing.flatMap(outlinesOf),
    desk = deskUnder(outlines),
    rects = outlines.map(rectAround),
    set = studioSet(kept);
  const corners = lampAndPlant(desk, rects, set),
    where = { ...corners, ...smallThings(desk, rects, corners, middleOf(desk).x, set) };
  const surface = insetBy(desk, EDGE_MM),
    fixed = byItsRack(standing, holder),
    taken = [...outlines, ...fixed.flatMap(outlinesOf)],
    views = sights(standing),
    studio: StudioStanding[] = [];
  const stand = holder?.stand && inMillimetres(holder.stand);
  const kinds: readonly StudioKind[] = stand ? [HOLDER, ...STUDIO_KINDS] : STUDIO_KINDS;
  for (const kind of kinds) {
    const at = kind === HOLDER ? { ...stand!, onDesk: true } : where[kind],
      mine = kind === HOLDER ? { kind, place: holder!.stand } : kept.find(item => item.kind === kind);
    if (!at) continue;
    const { width, depth } = sizeOfKind(kind),
      turn = mine?.place?.turn,
      wanted: Place = { x: snapped(at.x), z: snapped(at.z), ...(turn !== undefined && { turn }) },
      size = { width, depth };
    const own = outlineAt(size, wanted),
      // What the desk says is a place; one that is chosen here keeps out of sight and off the edge as well.
      stays = mine?.place
        ? within(own, desk) && free(own, taken)
        : at.onDesk && within(own, surface) && free(crownAt(kind, wanted), [...taken, ...views]),
      place = stays ? wanted : nearestFree(kind, wanted, surface, [...taken, ...views]);
    // Only a desk with no room left on it keeps one off.
    if (!place) continue;
    taken.push(outlineAt(size, place));
    studio.push({
      thing: { id: studioId(kind), place: inSteps(place) },
      name: kind === HOLDER ? HOLDER_NAME : STUDIO_NAMES[kind],
      size,
      beside: [],
      place,
      studio: kind,
      placed: !!mine?.place,
      moved: !!mine?.place && !stays,
    });
  }
  return [...fixed, ...studio];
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

const free = (own: Outline, taken: readonly Outline[]) => taken.every(other => fits(own, other, 0));

/** The free place nearest to the wanted one: its foot on the surface, and nothing of it in what is taken. */
function nearestFree(kind: StudioKind, wanted: Place, surface: Rect, taken: readonly Outline[]): Place | null {
  for (const at of around(wanted)) {
    const place = { ...wanted, ...at };
    if (within(outlineAt(sizeOfKind(kind), place), surface) && free(crownAt(kind, place), taken)) return place;
  }
  return null;
}

/**
 * What a change of the desk does to the studio, as part of the same step; `after` is the racks and gear as they will
 * stand. Every one gets its place written down, and one that something is put on steps aside. A desk left with nothing
 * on it has nothing written down, so that it is not kept for these.
 */
export function givingWay(studio: readonly StudioStanding[], after: readonly Standing[], holder?: Holder): DeskOp[] {
  if (!after.length) return [];
  const own = after.flatMap(outlinesOf),
    desk = deskUnder(own),
    things = [...own, ...byItsRack(after, holder).flatMap(outlinesOf)],
    views = sights(after),
    now = [...studio];
  return studio.flatMap((item, index) => {
    // What goes with its rack is never written down.
    if (item.studio === HOLDER && !item.placed) return [];
    // Something is put on it, or the desk has moved away from under it.
    const covered =
      !outlinesOf(item).every(own => within(own, desk) && free(own, things)) ||
      (!item.placed && !free(crownAt(item.studio, item.place), [...things, ...views]));
    const others = now.filter((_, at) => at !== index).flatMap(outlinesOf),
      aside = covered
        ? nearestFree(item.studio, item.place, insetBy(desk, EDGE_MM), [...things, ...views, ...others])
        : null;
    if (aside) now[index] = { ...item, place: aside };
    return item.placed && !item.moved && !aside ? [] : [studioOp(item.studio, inSteps(aside ?? item.place))];
  });
}

/** The holder put up in another way, with what of the studio that moves, as one change. */
export const holderChange = (standing: readonly Standing[], kept: readonly StudioThing[], next: Holder): DeskOp[] => [
  { holder: next },
  ...givingWay(studioStanding(standing, kept, next), standing, next),
];

/** Where the holder's stand comes to as it is taken off its rack: free desk near there, and out of sight of all. */
export function standFor(standing: readonly Standing[], studio: readonly StudioStanding[]): Place | null {
  const holder = studio.find(item => item.studio === HOLDER);
  if (!holder) return null;
  const outlines = standing.flatMap(outlinesOf),
    others = studio.filter(item => item !== holder).flatMap(outlinesOf),
    wanted = { x: snapped(holder.place.x), z: snapped(holder.place.z) },
    surface = insetBy(deskUnder(outlines), EDGE_MM),
    free = nearestFree(HOLDER, wanted, surface, [...outlines, ...others, ...sights(standing)]);
  return free && inSteps(free);
}
