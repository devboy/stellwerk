/**
 * How a long cable in the hand is drawn over what it lies on. The rope it is worked out as has few points, and each is
 * pushed out of a box on its own, which shows as flat runs with corners. This rounds how high it runs, never lower than
 * the rope itself and nowhere aside of it, so that it does not sink into what it rests on.
 */
import * as THREE from 'three';
import type { Point3 } from '../hardware/rope.ts';

/** As far along the cable as the rounding reaches to either side. */
const REACH_MM = 100;
/** It is never drawn further above the rope than about this, as something may stand out above it there. */
const LIFT_MM = 25;
/** Shorter than this it is left as it is, and from twice this on it is rounded all the way. */
const LONG_MM = 250;

export function drape(points: readonly Readonly<Point3>[], length: number): Point3[] {
  const part = THREE.MathUtils.smoothstep(length, LONG_MM, 2 * LONG_MM),
    last = points.length - 1;
  if (part === 0) return points.map(point => ({ ...point }));
  const reach = Math.max(1, Math.round(REACH_MM / (length / last))),
    at = (index: number) => Math.min(last, Math.max(0, index));
  // The highest around each, and then the mean of that, the nearer the more: nowhere below the rope.
  const high = points.map((_, index) => {
    let most = points[index]!.y;
    for (let off = -reach; off <= reach; off += 1) most = Math.max(most, points[at(index + off)]!.y);
    return most;
  });
  return points.map(({ x, y, z }, index) => {
    let sum = 0,
      weights = 0;
    for (let off = -reach; off <= reach; off += 1) {
      const weight = reach + 1 - Math.abs(off);
      sum += weight * high[at(index + off)]!;
      weights += weight;
    }
    // It leaves its plugs as the rope does, and rounds further in.
    const own = part * THREE.MathUtils.smoothstep(Math.min(index, last - index), 1, reach + 2);
    return { x, y: y + LIFT_MM * Math.tanh((sum / weights - y) / LIFT_MM) * own, z };
  });
}
