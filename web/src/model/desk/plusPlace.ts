/** Where the + for putting something on the desk stands: on free desk beside what is there, never over it. */
import { fits } from './fit.ts';
import { cornersOf, rectAround, type Outline, type Point, type Rect } from './outline.ts';

/** The square the + wants for itself. */
const SIDE_MM = 110;
/** What it keeps from what stands on the desk. */
const AWAY_MM = 40;
/** From the front of the first thing towards the back, as far as half of it: nearer the front it is under the hints. */
const BACK_MM = 190;

/**
 * `standing` is all that is on the desk, the first thing first; `desk` is its top. Right of everything, else left of it,
 * else before or behind the first thing; null where the desk has no free square left. `lying` is what it must not be
 * under, without standing further out for it.
 */
export function plusPlace(standing: readonly Outline[], desk: Rect, lying: readonly Outline[] = []): Point | null {
  const [first] = standing;
  if (!first) return null;
  const own = rectAround(first),
    all = rectAround(standing.flat()),
    half = SIDE_MM / 2,
    back = Math.min(BACK_MM, (own.maxZ - own.minZ) / 2),
    level = Math.max(desk.minZ + half, Math.min(own.maxZ - back, desk.maxZ - half)),
    middle = (own.minX + own.maxX) / 2;
  const offers: Point[] = [
    { x: all.maxX + AWAY_MM + half, z: level },
    { x: all.minX - AWAY_MM - half, z: level },
    { x: middle, z: all.maxZ + AWAY_MM + half },
    { x: middle, z: all.minZ - AWAY_MM - half },
  ];
  const free = ({ x, z }: Point) => {
    const square = cornersOf({ minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half });
    return (
      x - half >= desk.minX &&
      x + half <= desk.maxX &&
      z - half >= desk.minZ &&
      z + half <= desk.maxZ &&
      [...standing, ...lying].every(other => fits(square, other))
    );
  };
  return offers.find(free) ?? null;
}
