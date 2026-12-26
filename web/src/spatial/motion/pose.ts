import * as THREE from 'three';

/** Where a panel is in the world: the middle of its front as it is seen, which way it faces, and how large it is. */
export type Pose = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: number };
export type PanelSize = { width: number; height: number };

export const createPose = (): Pose => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: 1 });

export function copyPose(into: Pose, { position, quaternion, scale }: Pose): Pose {
  into.position.copy(position);
  into.quaternion.copy(quaternion);
  into.scale = scale;
  return into;
}

export function mixPose(into: Pose, from: Pose, to: Pose, part: number): Pose {
  into.position.lerpVectors(from.position, to.position, part);
  into.quaternion.slerpQuaternions(from.quaternion, to.quaternion, part);
  into.scale = from.scale + (to.scale - from.scale) * part;
  return into;
}

const corner = new THREE.Matrix4(),
  size = new THREE.Vector3();

/** The panel's frame at this pose: origin at its top left corner as it is seen, artwork facing +Z. */
export function frameOf(
  into: THREE.Matrix4,
  { position, quaternion, scale }: Pose,
  { width, height }: PanelSize,
): THREE.Matrix4 {
  return into
    .compose(position, quaternion, size.setScalar(scale))
    .multiply(corner.makeTranslation(-width / 2, height / 2, 0));
}

export function poseOf(into: Pose, frame: THREE.Matrix4, { width, height }: PanelSize): Pose {
  corner
    .makeTranslation(width / 2, -height / 2, 0)
    .premultiply(frame)
    .decompose(into.position, into.quaternion, size);
  into.scale = size.x;
  return into;
}
