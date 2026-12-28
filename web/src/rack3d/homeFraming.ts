import * as THREE from 'three';
import { leastAcross } from '../views/subject.ts';
import { boxCorners, framePoints, type CameraPose, type FreeArea } from './cameraRig.ts';

/** The least of its size alone that the rack keeps on screen for the sake of what stands beside it. */
const LEAST_SHARE = 0.55;

/** How far apart two boxes are; 0 where they touch or overlap. */
const gap = (one: THREE.Box3, other: THREE.Box3) =>
  new THREE.Vector3()
    .subVectors(one.min, other.max)
    .max(new THREE.Vector3().subVectors(other.min, one.max))
    .max(new THREE.Vector3())
    .length();

/**
 * Where the rack is at home: in the picture with what stands beside it, the nearest first, as many as leave the rack
 * large enough. The direction is the view's; only the aim and the distance follow from what is taken in. Each thing is
 * given by the corners it takes of the world.
 */
export function homeFraming(
  rack: readonly THREE.Vector3[],
  beside: readonly (readonly THREE.Vector3[])[],
  view: { yaw: number; pitch: number; margin: number },
  aspect: number,
  free?: FreeArea,
): CameraPose {
  const alone = framePoints(rack, view, aspect, free),
    own = new THREE.Box3().setFromPoints([...rack]),
    nearest = beside
      .map(points => ({ points, away: gap(own, new THREE.Box3().setFromPoints([...points])) }))
      .sort((a, b) => a.away - b.away);
  let home = alone,
    taken = rack;
  for (const { points } of nearest) {
    taken = [...taken, ...points];
    const wider = framePoints(taken, view, aspect, free);
    if (alone.distance < LEAST_SHARE * wider.distance) break;
    home = wider;
  }
  return home;
}

/**
 * Where a desk without a rack is at home: all that stands on it in the picture, however far apart, and never closer than
 * the least width. With nothing on it, the table.
 */
export function deskFraming(
  standing: readonly (readonly THREE.Vector3[])[],
  table: readonly THREE.Vector3[],
  view: { yaw: number; pitch: number; margin: number },
  aspect: number,
  free?: FreeArea,
): CameraPose {
  const all = standing.flat();
  if (!all.length) return framePoints(table, view, aspect, free);
  const box = new THREE.Box3().setFromPoints(all);
  [box.min.x, box.max.x] = leastAcross(box.min.x, box.max.x);
  return framePoints([...all, ...boxCorners(box)], view, aspect, free);
}
