/** Where the + for putting something on the desk stands: on free desk beside what is there, never over it. */
import { fits } from './fit.ts';
import { beside } from './nextPlace.ts';
import { cornersOf, rectAround, type Outline, type Point, type Rect } from './outline.ts';

/** The square the + wants for itself. */
const SIDE_MM = 110;
/** From the front of the first thing towards the back, as far as half of it: nearer the front it is under the hints. */
const BACK_MM = 190;

/**
 * `standing` is all that is on the desk, the first thing first; `desk` is its top. It marks the side where the next
 * thing lands; null where the desk has no free square left. What is of the studio is not told: it gives way to whatever
 * the + brings.
 */
export function plusPlace(standing: readonly Outline[], desk: Rect): Point | null {
  const [first] = standing;
  if (!first) return null;
  const own = rectAround(first),
    half = SIDE_MM / 2,
    back = Math.min(BACK_MM, (own.maxZ - own.minZ) / 2),
    level = Math.max(desk.minZ + half, Math.min(own.maxZ - back, desk.maxZ - half));
  const free = ({ x, z }: Point) => {
    const square = cornersOf({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half });
    return (
      x - half >= desk.minX &&
      x + half <= desk.maxX &&
      z - half >= desk.minZ &&
      z + half <= desk.maxZ &&
      standing.every(other => fits(square, other))
    );
  };
  return beside({ width: SIDE_MM, depth: SIDE_MM }, level, standing).find(free) ?? null;
}
