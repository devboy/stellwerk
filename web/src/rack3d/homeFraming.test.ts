import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { directionOf } from './cameraLimits.ts';
import { boxCorners, framePoints, type CameraPose } from './cameraRig.ts';
import { homeFraming } from './homeFraming.ts';

const VIEW = { yaw: 0.2, pitch: 0.26, margin: 1.04 };
const box = (x: number, width: number, height = 500) =>
  boxCorners(new THREE.Box3(new THREE.Vector3(x, 0, -100), new THREE.Vector3(x + width, height, 100)));
const rack = box(0, 540);
const devices = [box(600, 340, 60), box(980, 220, 60), box(1240, 140, 50)];

/** Whether all of the points are in the picture, above the part at the bottom that is covered. */
function seen(points: readonly THREE.Vector3[], pose: CameraPose, aspect: number, covered = 0) {
  const camera = new THREE.PerspectiveCamera(pose.fov, aspect, 1, 20000);
  camera.position.copy(directionOf(pose)).multiplyScalar(pose.distance).add(pose.target);
  camera.lookAt(pose.target);
  camera.updateMatrixWorld();
  return points.every(point => {
    const at = point.clone().project(camera);
    return Math.abs(at.x) <= 1 && at.y <= 1 && at.y >= 2 * covered - 1;
  });
}

test('a rack by itself is framed as it always was', () => {
  assert.deepEqual(homeFraming(rack, [], VIEW, 1.6), framePoints(rack, VIEW, 1.6));
});

for (const aspect of [1024 / 700, 1440 / 900, 2560 / 1440])
  test(`what stands beside the rack is in the picture, looked at the same way, at ${aspect.toFixed(2)}`, () => {
    const alone = framePoints(rack, VIEW, aspect),
      home = homeFraming(rack, devices, VIEW, aspect);
    assert.ok(seen([...rack, ...devices.flat()], home, aspect));
    assert.deepEqual([home.yaw, home.pitch], [alone.yaw, alone.pitch]);
    assert.ok(alone.distance >= 0.55 * home.distance);
  });

test('a desk too wide for the rack is framed up to the nearest neighbours that leave it large enough', () => {
  const near = box(600, 540),
    far = box(3000, 540),
    home = homeFraming(rack, [far, near], VIEW, 1.6);
  assert.ok(seen([...rack, ...near], home, 1.6));
  assert.ok(!seen(far, home, 1.6));
  assert.ok(framePoints(rack, VIEW, 1.6).distance >= 0.55 * home.distance);
});

test('with the bottom of the picture covered, all of it lands above that', () => {
  const all = [...rack, ...devices.flat()],
    home = homeFraming(rack, devices, VIEW, 1.6, { width: 1, height: 0.7, raise: 0.15 });
  assert.ok(seen(all, home, 1.6, 0.3));
  assert.ok(!seen(all, homeFraming(rack, devices, VIEW, 1.6), 1.6, 0.3));
});
