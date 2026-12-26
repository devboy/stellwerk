import * as THREE from 'three';
import type { Point } from '../../model/desk/outline.ts';
import { standard } from '../surfaceMaterial.ts';
import { createEased } from './motion.ts';

const ABOVE_MM = 0.4;
const RING = { radius: 42, width: 3 },
  ARM = { length: 36, width: 3.5 };
/** How much of the ink is seen while nobody is near, and while somebody is. */
const QUIET = 0.2,
  NEAR = 0.85;

/** The + as it is lightly printed on the desk where the next thing would come to stand. */
export function createPlusMark() {
  const material = standard({ color: 0xf2ead8, roughness: 0.9, transparent: true, depthWrite: false }),
    object = new THREE.Group(),
    flat = (geometry: THREE.BufferGeometry) => {
      const part = new THREE.Mesh(geometry.rotateX(-Math.PI / 2), material);
      part.receiveShadow = true;
      object.add(part);
      return geometry;
    },
    geometries = [
      flat(new THREE.RingGeometry(RING.radius - RING.width, RING.radius, 64)),
      flat(new THREE.PlaneGeometry(ARM.length, ARM.width)),
      flat(new THREE.PlaneGeometry(ARM.width, ARM.length)),
    ];
  object.name = 'desk-plus';
  object.visible = false;
  const ink = createEased(60);
  return {
    object,
    /** At this place of the desk, or gone at once, as it is where something else has the eye. */
    show(at: Point | null, near: boolean, moves: boolean) {
      object.visible = !!at;
      if (at) object.position.set(at.x, ABOVE_MM, at.z);
      ink.aim(near ? NEAR : QUIET, moves);
      material.opacity = ink.value;
    },
    /** True while it is on its way to another strength. */
    step(ms: number) {
      if (ink.there) return false;
      ink.step(ms);
      material.opacity = ink.value;
      return true;
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      material.dispose();
    },
  };
}
