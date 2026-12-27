import * as THREE from 'three';
import type { Bounds } from '../../rack2d/camera.ts';

/** The flat picture stands in front of all that is on the desk and above it, so that nothing is in its way. */
const STAGE = { ahead: 70, aboveDesk: 40 };

/**
 * Where a point of the flat picture is in the world. The picture faces the front, is as large as what it shows, and
 * stands over the middle of it from left to right. `ahead` lifts a point off the picture.
 */
export function flatStage(world: THREE.Box3, extent: Bounds) {
  const z = world.max.z + STAGE.ahead,
    top = world.min.y + STAGE.aboveDesk + extent.y + extent.height,
    left = (world.min.x + world.max.x) / 2 - (extent.x + extent.width / 2);
  return (x: number, y: number, ahead = 0) => new THREE.Vector3(left + x, top - y, z + ahead);
}
