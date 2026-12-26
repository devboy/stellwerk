import * as THREE from 'three';
import type { Standing } from './deskThings.ts';

/** How high the strip in front of a case is that its grip stands over. */
const STRIP_MM = 30;

/**
 * What the grip and the name of a thing stand at. A case has a handle of its own on its lid and its modules above its
 * front, so its grip stands low in front of it, near the desk it is moved on.
 */
export function gripBox({ kind, unit }: Standing): THREE.Box3 {
  const box = unit.footprint().case;
  return kind === 'rack'
    ? new THREE.Box3(
        new THREE.Vector3(box.min.x, box.min.y, box.max.z),
        new THREE.Vector3(box.max.x, box.min.y + STRIP_MM, box.max.z),
      )
    : box;
}
