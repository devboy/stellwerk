/**
 * Where the clips on one pin sit. They do not stack as plugs do: each takes hold from its own side and leans away from
 * the pin that way, so that every one of them is seen and can be pointed at.
 */
import * as THREE from 'three';
import { MOST_CLIPS, shareSides } from '../model/leads.ts';
import type { CableAnchor } from './cableRoute.ts';

/** How far a clip leans from the pin it holds. */
const LEAN_RAD = THREE.MathUtils.degToRad(48);
/** Each takes hold a little higher than the one before, so that their jaws do not run into each other. */
const RISE_MM = 0.7;

/**
 * The seat of each clip on a pin, in the order they were put on. A clip leans towards its lead's other end, given in
 * `towards`, as far as that side is still free; a new one turns none of those that are there.
 */
export function fanClips(pin: CableAnchor, towards: readonly (THREE.Vector3 | null)[]): CableAnchor[] {
  const normal = pin.normal.clone().normalize(),
    // Any direction along the panel will do, as long as it is the same every time.
    across = new THREE.Vector3(Math.abs(normal.x) < 0.9 ? 1 : 0, 0, Math.abs(normal.x) < 0.9 ? 0 : 1);
  across.addScaledVector(normal, -across.dot(normal)).normalize();
  const along = new THREE.Vector3().crossVectors(normal, across);
  // One side for each clip a pin takes.
  const sides = Array.from({ length: MOST_CLIPS }, (_, index) => {
    // Turned by half a step, so that no clip stands straight before or behind the pin from the front.
    const angle = ((index + 0.5) / MOST_CLIPS) * Math.PI * 2;
    return across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(along, Math.sin(angle));
  });
  const ways = towards.map(other => other?.clone().sub(pin.position));
  return shareSides(sides, towards.length, (side, nth) => ways[nth]?.dot(side) ?? 0).map((side, level) => ({
    position: pin.position.clone().addScaledVector(normal, level * RISE_MM),
    normal: normal.clone().multiplyScalar(Math.cos(LEAN_RAD)).addScaledVector(side, Math.sin(LEAN_RAD)),
    socket: 'pin',
  }));
}
