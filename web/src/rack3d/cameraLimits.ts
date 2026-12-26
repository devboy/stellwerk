import * as THREE from 'three';
import type { CameraPose } from './cameraRig.ts';

/** Where the user can take the camera: in front of the rack, above the desk, and never away from what belongs to it. */
export type CameraLimits = {
  /** What the camera looks at stays in here. */
  around: THREE.Box3;
  deskY: number;
  farthest: number;
  /** How far in front the camera has to be at this place, so that it is in nothing and has nothing in its way. */
  frontAt(x: number, y: number): number;
};

export const PITCH_LIMIT = 1.45,
  YAW_LIMIT = 1.4;
/** Within limits the camera looks up no steeper than this; from right below, the desk would push it around. */
const LOOKS_UP = 0.4;
const CLEAR_MM = { desk: 75, front: 45 };

export const directionOf = ({ yaw, pitch }: Pick<CameraPose, 'yaw' | 'pitch'>) =>
  new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

/** Moves on by this much, slower and slower towards a limit. From beyond it, the only way is back. */
export function eased(at: number, by: number, min: number, max: number, soft: number): number {
  const room = by > 0 ? max - at : at - min;
  return room <= 0 ? at : at + Math.sign(by) * Math.min(room, Math.abs(by) * Math.min(1, room / soft));
}

/** Looking at the same place from this far, the camera can go down to here. */
export function lowestPitch({ target, distance }: CameraPose, { deskY }: CameraLimits): number {
  return Math.max(
    -LOOKS_UP,
    Math.asin(THREE.MathUtils.clamp((deskY + CLEAR_MM.desk - target.y) / distance, -1, Math.sin(PITCH_LIMIT))),
  );
}

/** How far the camera would be somewhere it has no business to be, in millimetres. */
function astray(pose: CameraPose, { frontAt }: CameraLimits): number {
  const { x, y, z } = directionOf(pose).multiplyScalar(pose.distance).add(pose.target);
  return Math.max(0, frontAt(x, y) + CLEAR_MM.front - z);
}

const between = (from: CameraPose, to: CameraPose, part: number): CameraPose => ({
  target: from.target.clone().lerp(to.target, part),
  yaw: THREE.MathUtils.lerp(from.yaw, to.yaw, part),
  pitch: THREE.MathUtils.lerp(from.pitch, to.pitch, part),
  distance: THREE.MathUtils.lerp(from.distance, to.distance, part),
  fov: to.fov,
});
const ROUNDS = 7;

/** The largest part of something that is still possible, if none of it is. */
function mostOf(possible: (part: number) => boolean): number {
  let low = 0,
    high = 1;
  for (let round = 0; round < ROUNDS; round += 1) {
    const middle = (low + high) / 2;
    if (possible(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** Goes as far towards a pose as nothing is in the way. From where the camera shouldn't be, it may always come back. */
export function reachable(from: CameraPose, to: CameraPose, limits: CameraLimits): CameraPose {
  const now = astray(from, limits),
    free = (pose: CameraPose) => astray(pose, limits) <= now + 1e-6;
  if (free(to)) return to;
  const part = mostOf(middle => free(between(from, to, middle)));
  return part ? between(from, to, part) : from;
}

/** Closer up there is less room beside the rack, so the camera comes round to its front as far as it has to. */
export function roundToFront(pose: CameraPose, limits: CameraLimits): CameraPose {
  const turned = (part: number) => ({ ...pose, yaw: pose.yaw * part }),
    free = (part: number) => !astray(turned(part), limits);
  return free(1) || !free(0) ? pose : turned(mostOf(free));
}
