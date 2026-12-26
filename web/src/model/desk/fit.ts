/** Whether two things can stand where they are. */
import type { Outline, Point } from './outline.ts';

/** What has to stay free between two things. */
export const GAP_MM = 10;

/** Whether one side of `a` has all of `b` beyond it: then they don't lie on each other. */
function parted(a: Outline, b: Outline): boolean {
  return a.some((from, index) => {
    const to = a[(index + 1) % a.length]!,
      nx = to.z - from.z,
      nz = from.x - to.x,
      along = (points: Outline) => points.map(({ x, z }) => x * nx + z * nz),
      own = along(a),
      other = along(b);
    return Math.min(...other) >= Math.max(...own) || Math.max(...other) <= Math.min(...own);
  });
}

function toSide({ x, z }: Point, from: Point, to: Point): number {
  const dx = to.x - from.x,
    dz = to.z - from.z,
    part = Math.min(1, Math.max(0, ((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - from.x - dx * part, z - from.z - dz * part);
}

/** How near the corners of `a` come to the sides of `b`. */
const nearest = (a: Outline, b: Outline) =>
  Math.min(...a.flatMap(point => b.map((from, index) => toSide(point, from, b[(index + 1) % b.length]!))));

export const fits = (a: Outline, b: Outline, gap = GAP_MM) =>
  (parted(a, b) || parted(b, a)) && Math.min(nearest(a, b), nearest(b, a)) >= gap - 1e-6;
