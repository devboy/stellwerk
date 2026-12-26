import * as THREE from 'three';
import type { CameraPose } from '../../rack3d/cameraRig.ts';

/** A direction to look from, with the axes of the picture it gives. Things can be composed in that picture and still have depth. */
export type Vantage = { yaw: number; pitch: number; right: THREE.Vector3; up: THREE.Vector3; toward: THREE.Vector3 };

export function vantage(yaw: number, pitch: number): Vantage {
  const toward = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  return { yaw, pitch, toward, right, up: new THREE.Vector3().crossVectors(toward, right) };
}

/** A place across, up and towards the viewer, in the world. */
export const placeIn = ({ right, up, toward }: Vantage, across: number, upward: number, near: number) =>
  new THREE.Vector3().addScaledVector(right, across).addScaledVector(up, upward).addScaledVector(toward, near);

const FOV = 38,
  ROUNDS = 12;
/** What has to stay free at the edges of the picture, as parts of its width and height. */
export type Margins = { left: number; right: number; top: number; bottom: number };

/** Where the camera has to stand so that these points fill the picture up to its margins, in the middle of what is left. */
export function frameFrom(
  { yaw, pitch, right, up, toward }: Vantage,
  points: readonly THREE.Vector3[],
  aspect: number,
  margins: Margins,
): CameraPose {
  const tall = Math.tan(THREE.MathUtils.degToRad(FOV / 2)),
    wide = tall * Math.max(aspect, 0.1),
    target = new THREE.Vector3();
  const fillWide = wide * Math.max(0.2, 1 - margins.left - margins.right),
    fillTall = tall * Math.max(0.2, 1 - margins.top - margins.bottom);
  const across = (margins.left - margins.right) * wide,
    upward = (margins.bottom - margins.top) * tall;
  for (const point of points) target.addScaledVector(point, 1 / points.length);
  let distance = 1000;
  // Near things move further across the picture than far ones, so the middle and the distance are found in turns.
  for (let round = 0; round < ROUNDS; round += 1) {
    let left = Infinity,
      most = -Infinity,
      bottom = Infinity,
      top = -Infinity,
      needed = 0;
    for (const point of points) {
      const x = point.dot(right) - target.dot(right),
        y = point.dot(up) - target.dot(up),
        near = point.dot(toward) - target.dot(toward),
        away = Math.max(1, distance - near);
      left = Math.min(left, x / away);
      most = Math.max(most, x / away);
      bottom = Math.min(bottom, y / away);
      top = Math.max(top, y / away);
      needed = Math.max(
        needed,
        near + Math.abs(x - across * away) / fillWide,
        near + Math.abs(y - upward * away) / fillTall,
      );
    }
    target
      .addScaledVector(right, ((left + most) / 2 - across) * distance)
      .addScaledVector(up, ((bottom + top) / 2 - upward) * distance);
    distance = needed;
  }
  return { target, yaw, pitch, distance, fov: FOV };
}
