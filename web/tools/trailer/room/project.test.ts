import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { planeTransform, type PlaneFrame, type View } from './project.ts';

const camera = new THREE.PerspectiveCamera(38, 16 / 9, 4, 14000);
camera.position.set(400, 220, 560);
camera.lookAt(53, 80, 160);
camera.updateMatrixWorld();

const view: View = {
  matrix: new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(),
  canvas: [12, 30, 1920, 1080],
};
const desk: PlaneFrame = { origin: [120, -4, 300], along: [0.94, 0, 0.34], down: [-0.34, 0, 0.94] };

/** Where the camera itself shows a world point, in the film's pixels. */
function shown([x, y, z]: readonly number[]) {
  const at = new THREE.Vector3(x, y, z).project(camera);
  return [12 + ((at.x + 1) / 2) * 1920, 30 + ((1 - at.y) / 2) * 1080];
}

/** Where CSS puts a pixel of an element that has this `matrix3d`. */
function moved(matrix: readonly number[], x: number, y: number) {
  const at = new THREE.Vector4(x, y, 0, 1).applyMatrix4(new THREE.Matrix4().fromArray(matrix));
  return [at.x / at.w, at.y / at.w];
}

test('an element lies where the camera shows its plane, in perspective', () => {
  const density = 4,
    matrix = planeTransform(view, desk, density)!;
  for (const [x, y] of [
    [0, 0],
    [800, 0],
    [800, 400],
    [-200, 1200],
  ] as const) {
    const world = [0, 1, 2].map(
      axis => desk.origin[axis]! + (x / density) * desk.along[axis]! + (y / density) * desk.down[axis]!,
    );
    const [sx, sy] = moved(matrix, x, y),
      [wx, wy] = shown(world);
    assert.ok(Math.hypot(sx! - wx!, sy! - wy!) < 1e-6, `${x},${y}: ${sx},${sy} is not ${wx},${wy}`);
  }
});

test('nothing is laid out from a point behind the camera', () => {
  assert.equal(planeTransform(view, { ...desk, origin: [1200, 220, 1500] }), null);
});
