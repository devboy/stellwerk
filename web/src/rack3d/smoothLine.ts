import type { Point3 } from '../hardware/rope.ts';

const AXES = 3,
  TERMS = 4;

/**
 * Lays points evenly over a smooth curve through others: the centripetal curve of three.js, value for value. It works
 * out each stretch once instead of for every point, as cables that move are drawn anew in every frame.
 */
export function createSmoothLine(count: number): { through(points: readonly Readonly<Point3>[]): Float64Array } {
  const laid = new Float64Array(count * AXES),
    terms = new Float64Array(AXES * TERMS),
    known = new Float64Array(TERMS * AXES);
  const put = (at: number, { x, y, z }: Readonly<Point3>) => {
    known[at * 3] = x;
    known[at * 3 + 1] = y;
    known[at * 3 + 2] = z;
  };
  /** Goes on straight beyond an end. */
  const beyond = (at: number, end: Readonly<Point3>, next: Readonly<Point3>) => {
    known[at * 3] = end.x - next.x + end.x;
    known[at * 3 + 1] = end.y - next.y + end.y;
    known[at * 3 + 2] = end.z - next.z + end.z;
  };
  const gap = (a: number, b: number) =>
    ((known[a * 3]! - known[b * 3]!) ** 2 +
      (known[a * 3 + 1]! - known[b * 3 + 1]!) ** 2 +
      (known[a * 3 + 2]! - known[b * 3 + 2]!) ** 2) **
    0.25;
  const work = (points: readonly Readonly<Point3>[], stretch: number) => {
    const last = points.length - 1,
      a = points[stretch]!,
      b = points[stretch + 1]!;
    put(1, a);
    put(2, b);
    if (stretch > 0) put(0, points[stretch - 1]!);
    else beyond(0, points[0]!, points[1]!);
    if (stretch + 2 <= last) put(3, points[stretch + 2]!);
    else beyond(3, points[last]!, points[last - 1]!);
    let before = gap(0, 1),
      here = gap(1, 2),
      after = gap(2, 3);
    // Points in the same place leave no way between them.
    if (here < 1e-4) here = 1;
    if (before < 1e-4) before = here;
    if (after < 1e-4) after = here;
    for (let axis = 0; axis < AXES; axis += 1) {
      const p0 = known[axis]!,
        p1 = known[3 + axis]!,
        p2 = known[6 + axis]!,
        p3 = known[9 + axis]!;
      const leaves = ((p1 - p0) / before - (p2 - p0) / (before + here) + (p2 - p1) / here) * here;
      const arrives = ((p2 - p1) / here - (p3 - p1) / (here + after) + (p3 - p2) / after) * here;
      terms[axis * TERMS] = p1;
      terms[axis * TERMS + 1] = leaves;
      terms[axis * TERMS + 2] = -3 * p1 + 3 * p2 - 2 * leaves - arrives;
      terms[axis * TERMS + 3] = 2 * p1 - 2 * p2 + leaves + arrives;
    }
  };
  return {
    through(points) {
      let current = -1;
      for (let index = 0; index < count; index += 1) {
        const at = (index / (count - 1)) * (points.length - 1),
          stretch = Math.min(points.length - 2, Math.floor(at)),
          t = at - stretch;
        if (stretch !== current) work(points, (current = stretch));
        for (let axis = 0; axis < AXES; axis += 1) {
          const term = axis * TERMS;
          laid[index * AXES + axis] =
            terms[term]! + terms[term + 1]! * t + terms[term + 2]! * t * t + terms[term + 3]! * t * t * t;
        }
      }
      return laid;
    },
  };
}
