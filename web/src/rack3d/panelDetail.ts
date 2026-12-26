import * as THREE from 'three';

type Panel = { object: THREE.Object3D; width: number; height: number };

/** Measures how many screen pixels a millimetre of a panel covers at its nearest point; 0 while the panel is out of view. */
export function createDetailMeter(camera: THREE.PerspectiveCamera, viewHeightPx: number) {
  camera.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const pixelsAtOneMm = viewHeightPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2)));
  const eye = new THREE.Vector3(),
    bounds = new THREE.Sphere();
  return ({ object, width, height }: Panel) => {
    bounds.center.set(width / 2, -height / 2, 0);
    bounds.radius = Math.hypot(width, height) / 2;
    if (!frustum.intersectsSphere(bounds.applyMatrix4(object.matrixWorld))) return 0;
    object.worldToLocal(eye.copy(camera.position));
    const distance = Math.hypot(
      eye.x - THREE.MathUtils.clamp(eye.x, 0, width),
      eye.y - THREE.MathUtils.clamp(eye.y, -height, 0),
      eye.z,
    );
    return pixelsAtOneMm / Math.max(camera.near, distance);
  };
}
