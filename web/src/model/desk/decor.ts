/** Where speakers, lamp and plant go, so that they are never in the way of a thing. */
import { fits } from './fit.ts';
import { cornersOf, rectAround, type Point, type Rect } from './outline.ts';

/** The speakers stand this far from the middle, and further out for what needs the room. */
const SPEAKER = { spread: 700, clear: 365, behind: 215 };
/** From the back left corner of the desk, with the square each takes. */
const PLANT = { x: 200, z: 240, width: 200 },
  LAMP = { x: 430, z: 105, width: 120 };
/** Where they stand on the floor, from the side of the desk and from its back. */
const ON_FLOOR = { beside: 220, z: 300 };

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
