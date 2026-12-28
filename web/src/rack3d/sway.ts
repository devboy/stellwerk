/** The little give of a short cable: its middle comes after its plugs, overshoots and settles. */
import * as THREE from 'three';

export type Sway = {
  /** Follows the point between the plugs and returns whether the middle is still on its way. */
  follow(target: THREE.Vector3, seconds: number): boolean;
  /** How far the middle is behind, in millimetres. */
  readonly offset: THREE.Vector3;
};

/** How often a second it would swing to and fro, and how much of that is taken out of it: 1 would be all. */
const HERTZ = 5,
  DAMPING = 0.45;
const MOST_MM = 7;
const STEP_S = 1 / 240;

export function createSway(at: THREE.Vector3): Sway {
  const middle = at.clone(),
    speed = new THREE.Vector3(),
    offset = new THREE.Vector3(),
    pull = new THREE.Vector3();
  const omega = 2 * Math.PI * HERTZ;
  return {
    offset,
    follow(target, seconds) {
      for (let left = Math.min(seconds, 0.1); left > 1e-9; left -= STEP_S) {
        const step = Math.min(STEP_S, left);
        pull
          .subVectors(target, middle)
          .multiplyScalar(omega * omega)
          .addScaledVector(speed, -2 * DAMPING * omega);
        speed.addScaledVector(pull, step);
        middle.addScaledVector(speed, step);
      }
      offset.subVectors(middle, target).clampLength(0, MOST_MM);
      middle.addVectors(target, offset);
      const moving = offset.length() > 0.05 || speed.length() > 1;
      if (!moving) {
        middle.copy(target);
        speed.set(0, 0, 0);
        offset.set(0, 0, 0);
      }
      return moving;
    },
  };
}
