/**
 * What of a desk lies between a thing and whoever sees it on coming to it: nothing that decorates the desk is put there.
 */
import { cornersOf, rectAround, type Outline, type Point } from './outline.ts';

/** Where one looks from, seen from the middle of a thing's front: a little to the right, at about a metre and a half. */
const SEAT = { left: -200, right: 800, away: 1450 };

const turns = (from: Point, via: Point, to: Point) =>
  (via.x - from.x) * (to.z - from.z) - (via.z - from.z) * (to.x - from.x);

/** The smallest shape without dents around these, going round as `cornersOf` does. */
function hull(points: readonly Point[]): Outline {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  const half = (all: readonly Point[]) => {
    const kept: Point[] = [];
    for (const point of all) {
      while (kept.length > 1 && turns(kept.at(-2)!, kept.at(-1)!, point) <= 0) kept.pop();
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.toReversed())];
}

/** The ground from which something would be seen over this thing. */
export function sightOf(thing: Outline): Outline {
  const rect = rectAround(thing),
    x = (rect.minX + rect.maxX) / 2,
    z = rect.maxZ + SEAT.away;
  return hull([...cornersOf(rect), { x: x + SEAT.left, z }, { x: x + SEAT.right, z }]);
}
