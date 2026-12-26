/** Where speakers, lamp, plants and what else decorates the desk go, so that they are never in the way of a thing. */
import { fits } from './fit.ts';
import { cornersOf, rectAround, type Point, type Rect } from './outline.ts';

/** The speakers stand this far from the middle, and further out for what needs the room. */
const SPEAKER = { spread: 700, clear: 365, behind: 215 };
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
/** Under the desk, right of the middle. */
const SUBWOOFER = { x: 520, z: 190 };

export type DecorPlace = Point & { onDesk: boolean };

/** Left and right of the middle of the desk, behind its back edge. */
export function speakerPlaces(desk: Rect, standing: readonly Rect[], centre = 0): Point[] {
  const all = rectAround(standing.flatMap(cornersOf)),
    spread = Math.max(SPEAKER.spread, Math.max(centre - all.minX, all.maxX - centre) + SPEAKER.clear);
  return [-1, 1].map(side => ({ x: centre + side * spread, z: desk.minZ - SPEAKER.behind }));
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

export const lampAndPlant = (desk: Rect, standing: readonly Rect[]) => ({
  plant: cornerFor(PLANT, desk, standing, desk.minX - ON_FLOOR.beside),
  lamp: cornerFor(LAMP, desk, standing, desk.maxX + ON_FLOOR.beside),
});

const squareOf = (place: DecorPlace, width: number) => rectAround(squareAt(place, width));

/**
 * The cactus and the headphones: at their spot, else its mirror image on the left, else further in or out, so that they
 * are on top of nothing. Where the desk is that full they are on the floor beside it.
 */
export function smallThings(
  desk: Rect,
  standing: readonly Rect[],
  { lamp, plant }: { lamp: DecorPlace; plant: DecorPlace },
  centre = 0,
) {
  const taken = [...standing, squareOf(plant, PLANT.width), squareOf(lamp, LAMP.width)];
  const spotFor = ({ x, z, width }: typeof CACTUS, floorZ: number): DecorPlace => {
    const sides = [desk.minX + width, desk.maxX - width],
      [near, far] = x < 0 ? sides : sides.reverse(),
      columns = [centre + x, near!, centre - x, far!],
      rows = [desk.minZ + z, desk.maxZ - width];
    for (const row of rows)
      for (const column of columns) {
        const at = { x: column, z: Math.min(row, desk.maxZ - width / 2), onDesk: true };
        const square = squareAt(at, width);
        if (taken.every(thing => fits(square, cornersOf(thing)))) {
          taken.push(squareOf(at, width));
          return at;
        }
      }
    return { x: desk.maxX + ON_FLOOR.beside, z: desk.minZ + floorZ, onDesk: false };
  };
  return { cactus: spotFor(CACTUS, 700), headphones: spotFor(HEADPHONES, 1000) };
}

export const subwooferPlace = (desk: Rect, centre = 0): Point => ({
  x: centre + SUBWOOFER.x,
  z: desk.minZ + SUBWOOFER.z,
});
