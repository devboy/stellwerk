import * as THREE from 'three';
import { caseFrontAt, type Cabinet } from './cabinet.ts';
import type { Picker } from './picker.ts';

/** The rack is gone when its modules fill this little of the picture and this little of the rack is in it. It is back a bit later, so that nothing flickers. */
const GONE = { filled: 0.25, inside: 0.4 },
  BACK = { filled: 0.32, inside: 0.5 };
const LOOKS = { across: 16, down: 10 },
  DEPTH_MM = 1;

const middles = (count: number) => Array.from({ length: count }, (_, index) => (index + 0.5) / count);

export type RackSight = {
  /** `at` is where the rack of this case stands in the world. */
  inView(camera: THREE.Camera, cabinet: Cabinet, at: THREE.Matrix4): boolean;
};

/** Whether the user still has the rack before them: close up it fills the picture, from afar it is all there. */
export function createRackSight(picker: Pick<Picker, 'surfaces' | 'blockerDistance'>): RackSight {
  const caster = new THREE.Raycaster(),
    at = new THREE.Vector2(),
    point = new THREE.Vector3();
  let there = true;

  const seesModule = (camera: THREE.Camera, across: number, down: number) => {
    caster.setFromCamera(at.set(across * 2 - 1, down * 2 - 1), camera);
    const [nearest] = picker.surfaces(caster.ray);
    return !!nearest && picker.blockerDistance(caster.ray) > nearest.distance - DEPTH_MM;
  };
  const inPicture = (camera: THREE.Camera, at: THREE.Matrix4, x: number, y: number, z: number) => {
    point.set(x, y, z).applyMatrix4(at).project(camera);
    return Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1;
  };
  const share = (across: number, down: number, holds: (across: number, down: number) => boolean) => {
    const held = middles(across).reduce((sum, x) => sum + middles(down).filter(y => holds(x, y)).length, 0);
    return held / (across * down);
  };

  return {
    inView(camera, cabinet, at) {
      const { min, max } = cabinet.bounds,
        least = there ? GONE : BACK;
      const filled = share(LOOKS.across, LOOKS.down, (x, y) => seesModule(camera, x, y));
      const inside = share(6, 6, (x, y) => {
        const height = min.y + (max.y - min.y) * y;
        return inPicture(camera, at, min.x + (max.x - min.x) * x, height, caseFrontAt(cabinet, height));
      });
      return (there = filled > least.filled || inside > least.inside);
    },
  };
}
