import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createDetailMeter } from './panelDetail.ts';

test('panel detail follows the nearest visible point of a panel', () => {
  const camera = new THREE.PerspectiveCamera(90, 1, 1, 10000);
  camera.position.set(100, -64, 500);
  const meter = createDetailMeter(camera, 2000);
  const panel = (x: number, width: number) => {
    const object = new THREE.Object3D();
    object.position.x = x;
    object.updateMatrixWorld();
    return { object, width, height: 128 };
  };
  assert.ok(Math.abs(meter(panel(0, 200)) - 2) < 1e-9, '1000 px per unit slope at 500 mm');
  assert.ok(
    Math.abs(meter(panel(-2000, 4000)) - 2) < 1e-9,
    'a wide panel is as close as the part in front of the camera',
  );
  assert.ok(meter(panel(400, 200)) < 2);
  assert.equal(meter(panel(3000, 200)), 0);
});
