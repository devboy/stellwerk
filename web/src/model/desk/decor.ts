/** Where speakers, lamp, plants and what else decorates the desk go, so that they are never in the way of a thing. */
import { DESK_GRID, type StudioThing } from '../../generated/contracts.ts';
import { railFront } from './deskFrame.ts';
import { fits } from './fit.ts';
import { cornersOf, rectAround, type Point, type Rect } from './outline.ts';

/**
 * The speakers stand this far from the middle, further out for what needs the room, and no further in from the ends of a
 * grown desk than `inset`.
 */
const SPEAKER = { spread: 700, clear: 365, inset: 300, behind: 215 };
/** From the back left corner of the desk, with the square each takes. */
const PLANT = { x: 200, z: 240, width: 200 },
  LAMP = { x: 430, z: 105, width: 120 };
/** Where they stand on the floor, from the side of the desk and from its back. */
const ON_FLOOR = { beside: 220, z: 300 };
/**
 * Where small things like to be, from the middle and from the back of the desk, near enough to be seen. New devices and
 * the button for them go to the right of the case, so the headphones lie left of it, by the lamp.
 */
const CACTUS = { x: 640, z: 120, width: 90 },
  HEADPHONES = { x: -520, z: 360, width: 260 };
/** The ten-inch subwoofer, by its maker's data sheet. */
export const SUBWOOFER = { width: 479, height: 341, depth: 310 };
/** Between the subwoofer and the low rail of the frame. */
const AIR = 50;

export type DecorPlace = Point & { onDesk: boolean };

/** What of the studio stands on the desk and can be moved by hand, with the room it takes and how high it is. */
export const STUDIO_SIZE = {
  plant: { width: PLANT.width, depth: PLANT.width, height: 260 },
  lamp: { width: LAMP.width, depth: LAMP.width, height: 210 },
  cactus: { width: CACTUS.width, depth: CACTUS.width, height: 220 },
  headphones: { width: HEADPHONES.width, depth: HEADPHONES.width, height: 110 },
} as const;
export type StudioDecor = keyof typeof STUDIO_SIZE;
export const STUDIO_NAMES: Readonly<Record<StudioDecor, string>> = {
  plant: 'Plant',
  lamp: 'Lamp',
  cactus: 'Cactus',
  headphones: 'Headphones',
};
/** Where the user put what of the studio, or that it is off the desk. What is not named steps aside by itself. */
export type StudioSet = Partial<Record<StudioDecor, Point | 'off'>>;

/** Where one of them is: where it was put, nowhere, or wherever `aside` finds it a place. */
function setOr(set: StudioSet, kind: StudioDecor, aside: () => DecorPlace): DecorPlace | null {
  const at = set[kind];
  return at === 'off' ? null : at ? { ...at, onDesk: true } : aside();
}

/** What was put somewhere by hand, which the others keep off. */
const taken = (set: StudioSet): Rect[] =>
  (Object.entries(set) as [StudioDecor, Point | 'off'][]).flatMap(([kind, at]) =>
    at === 'off' ? [] : [rectAround(squareAt(at, STUDIO_SIZE[kind].width))],
  );

/** How far from the middle a speaker has to stand to be clear of what stands on the desk. */
export function speakerSpread(standing: readonly Rect[], centre = 0): number {
  const all = rectAround(standing.flatMap(cornersOf));
  return Math.max(SPEAKER.spread, Math.max(centre - all.minX, all.maxX - centre) + SPEAKER.clear);
}

/** Left and right behind the desk's back edge, each as far out as its own side of the desk asks. */
export function speakerPlaces(desk: Rect, standing: readonly Rect[], centre = 0): Point[] {
  const all = rectAround(standing.flatMap(cornersOf));
  return [-1, 1].map(side => {
    const things = side < 0 ? centre - all.minX : all.maxX - centre,
      end = side < 0 ? centre - desk.minX : desk.maxX - centre;
    return {
      x: centre + side * Math.max(SPEAKER.spread, things + SPEAKER.clear, end - SPEAKER.inset),
      z: desk.minZ - SPEAKER.behind,
    };
  });
}

const squareAt = ({ x, z }: Point, width: number) =>
  cornersOf({ minX: x - width / 2, maxX: x + width / 2, minZ: z - width / 2, maxZ: z + width / 2 });

/** A back corner of the desk that is free, the left one first; the floor beside the desk where neither is. */
function cornerFor({ x, z, width }: typeof PLANT, desk: Rect, standing: readonly Rect[], floorX: number): DecorPlace {
  const free = [desk.minX + x, desk.maxX - x]
    .map(at => ({ x: at, z: desk.minZ + z }))
    .find(at => standing.every(thing => fits(squareAt(at, width), cornersOf(thing))));
  return free ? { ...free, onDesk: true } : { x: floorX, z: desk.minZ + ON_FLOOR.z, onDesk: false };
}

export function lampAndPlant(desk: Rect, standing: readonly Rect[], set: StudioSet = {}) {
  const off = [...standing, ...taken(set)];
  return {
    plant: setOr(set, 'plant', () => cornerFor(PLANT, desk, off, desk.minX - ON_FLOOR.beside)),
    lamp: setOr(set, 'lamp', () => cornerFor(LAMP, desk, off, desk.maxX + ON_FLOOR.beside)),
  };
}

const squareOf = (place: DecorPlace, width: number) => rectAround(squareAt(place, width));

/**
 * The cactus and the headphones: at their spot, else its mirror image on the left, else further in or out, so that they
 * are on top of nothing. Where the desk is that full they are on the floor beside it.
 */
export function smallThings(
  desk: Rect,
  standing: readonly Rect[],
  { lamp, plant }: { lamp: DecorPlace | null; plant: DecorPlace | null },
  centre = 0,
  set: StudioSet = {},
) {
  const covered = [...standing, ...taken(set)];
  if (plant) covered.push(squareOf(plant, PLANT.width));
  if (lamp) covered.push(squareOf(lamp, LAMP.width));
  const spotFor = ({ x, z, width }: typeof CACTUS, floorZ: number): DecorPlace => {
    const sides = [desk.minX + width, desk.maxX - width],
      [near, far] = x < 0 ? sides : sides.reverse(),
      columns = [centre + x, near!, centre - x, far!],
      rows = [desk.minZ + z, desk.maxZ - width];
    for (const row of rows)
      for (const column of columns) {
        const at = { x: column, z: Math.min(row, desk.maxZ - width / 2), onDesk: true };
        const square = squareAt(at, width);
        if (covered.every(thing => fits(square, cornersOf(thing)))) {
          covered.push(squareOf(at, width));
          return at;
        }
      }
    return { x: desk.maxX + ON_FLOOR.beside, z: desk.minZ + floorZ, onDesk: false };
  };
  return {
    cactus: setOr(set, 'cactus', () => spotFor(CACTUS, 700)),
    headphones: setOr(set, 'headphones', () => spotFor(HEADPHONES, 1000)),
  };
}

/** In the middle under the desk, towards the back, so that the legs of whoever sits there have room. */
export const subwooferPlace = (desk: Rect): Point => ({
  x: (desk.minX + desk.maxX) / 2,
  z: desk.minZ + railFront + AIR + SUBWOOFER.depth / 2,
});

/** What a desk keeps about them, as places in millimetres of its top; `origin` is where the desk counts from. */
export function studioSet(studio: readonly StudioThing[] | undefined, origin: Point = { x: 0, z: 0 }): StudioSet {
  const set: StudioSet = {};
  for (const { kind, place, off } of studio ?? [])
    if (kind in STUDIO_SIZE && (off || place))
      set[kind as StudioDecor] = off
        ? 'off'
        : { x: origin.x + place!.x * DESK_GRID.stepMm, z: origin.z + place!.z * DESK_GRID.stepMm };
  return set;
}

/** A desk too full for one of them on its top reaches out to where that one stands. */
export function deskReaching(desk: Rect, set: StudioSet): Rect {
  const kept = taken(set).flatMap(cornersOf);
  return kept.length ? rectAround([...cornersOf(desk), ...kept]) : desk;
}

/** Those that stand on the desk itself, each with what it takes of it. */
export function studioOnDesk(desk: Rect, standing: readonly Rect[], set: StudioSet) {
  const decor = lampAndPlant(desk, standing, set),
    places = { ...decor, ...smallThings(desk, standing, decor, 0, set) };
  return (Object.keys(STUDIO_SIZE) as StudioDecor[]).flatMap(kind => {
    const at = places[kind];
    return at?.onDesk ? [{ kind, name: STUDIO_NAMES[kind], outline: squareAt(at, STUDIO_SIZE[kind].width) }] : [];
  });
}
