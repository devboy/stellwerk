import * as THREE from 'three';

/** Where a panel stands: the middle of its front, which way it faces, and how large it is. */
export type Standing = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: number };
export type Size = { width: number; height: number };
/** A camera that looks straight at `target` from this far away, turned by `yaw` and `pitch`. */
export type Shot = { target: THREE.Vector3; yaw: number; pitch: number; distance: number; fov: number };
export type Arrangement = { standings: ReadonlyMap<string, Standing>; shot: Shot };

export const FOV = 38;
/** How much of the scene, in millimetres, a camera this far away sees from top to bottom. */
export const seenHeight = (distance: number) => 2 * distance * Math.tan(THREE.MathUtils.degToRad(FOV / 2));

const euler = new THREE.Euler(0, 0, 0, 'YXZ');
export const stand = (x: number, y: number, z: number, yaw = 0, lean = 0, scale = 1): Standing => ({
  position: new THREE.Vector3(x, y, z),
  quaternion: new THREE.Quaternion().setFromEuler(euler.set(-lean, yaw, 0)),
  scale,
});
