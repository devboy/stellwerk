import * as THREE from 'three';
import type { CableAnchor } from '../../rack3d/cableRoute.ts';

const POINTS = 64;
/** How widely corners are rounded, and the most work that may take. */
const ROUNDING_MM = 15,
  MOST_PASSES = 60;
/** How far a cable comes out in front of a panel before it turns. */
const OUT_MM = 30;
const SAG = 0.05,
  MOST_SAG_MM = 26;

/** A soft line from one plug to the other, by way of some corners, with a little weight of its own. */
export function streamLine(start: CableAnchor, end: CableAnchor, corners: readonly THREE.Vector3[]): THREE.Vector3[] {
  const out = ({ position, normal }: CableAnchor) => position.clone().addScaledVector(normal, OUT_MM);
  const way = [start.position, out(start), ...corners, out(end), end.position],
    lengths = [0];
  for (let index = 1; index < way.length; index += 1)
    lengths.push(lengths[index - 1]! + way[index]!.distanceTo(way[index - 1]!));
  const whole = lengths.at(-1)!,
    last = POINTS - 1;
  let stretch = 1;
  const points = Array.from({ length: POINTS }, (_, index) => {
    const along = (whole * index) / last;
    while (stretch < way.length - 1 && lengths[stretch]! < along) stretch += 1;
    const span = lengths[stretch]! - lengths[stretch - 1]!;
    return new THREE.Vector3().lerpVectors(
      way[stretch - 1]!,
      way[stretch]!,
      span > 0 ? (along - lengths[stretch - 1]!) / span : 0,
    );
  });
  // The first piece keeps the direction of its plug; everything after it rounds off.
  const passes = Math.min(MOST_PASSES, Math.ceil(2 * ((ROUNDING_MM * last) / whole) ** 2));
  for (let pass = 0; pass < passes; pass += 1)
    for (let index = 2; index < last - 1; index += 1) {
      const point = points[index]!,
        before = points[index - 1]!,
        after = points[index + 1]!;
      point.set(
        (before.x + 2 * point.x + after.x) / 4,
        (before.y + 2 * point.y + after.y) / 4,
        (before.z + 2 * point.z + after.z) / 4,
      );
    }
  const sag = Math.min(MOST_SAG_MM, whole * SAG);
  points.forEach((point, index) => {
    const t = index / last;
    point.y -= sag * 16 * t * t * (1 - t) * (1 - t);
  });
  return points;
}
