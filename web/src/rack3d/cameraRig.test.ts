import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { roomLimits } from './cameraLimits.ts';
import { createCameraRig } from './cameraRig.ts';

function seenAcross(covered: number) {
  const rig = createCameraRig(() => {}),
    box = new THREE.Box3(new THREE.Vector3(-320, 0, -300), new THREE.Vector3(320, 700, 250));
  rig.setAspect(1.6);
  rig.setPose(
    rig.framing(box, { yaw: 0, pitch: 0.1, margin: 1.05 }, { width: 1 - covered, height: 1, aside: covered }),
  );
  rig.camera.updateMatrixWorld(true);
  const across = [-320, 320].flatMap(x =>
    [0, 700].flatMap(y => [-300, 250].map(z => new THREE.Vector3(x, y, z).project(rig.camera).x)),
  );
  return { left: Math.min(...across), right: Math.max(...across) };
}

test('a framed box sits in the middle of the part of the view that nothing covers', () => {
  for (const covered of [0, 0.2, 0.35]) {
    const { left, right } = seenAcross(covered);
    assert.ok(Math.abs((left + right) / 2 + covered) < 0.002, `${covered}: ${left} to ${right}`);
    assert.ok(left >= -1 && right <= 1 - 2 * covered);
  }
});

/** A case that leans back, with other things on both sides of it. */
const frontAt = (x: number, y: number) =>
  Math.abs(x) < 330 ? (y > 420 ? -Infinity : 250 - Math.max(0, y) * 0.8) : 250;
const limited = () => {
  const rig = createCameraRig(() => {});
  rig.setPose({ target: new THREE.Vector3(0, 200, 0), yaw: 0.2, pitch: 0.26, distance: 1200, fov: 38 });
  rig.limitTo(
    roomLimits({
      around: new THREE.Box3(new THREE.Vector3(-350, -40, -250), new THREE.Vector3(700, 450, 300)),
      deskY: -52,
      farthest: 2600,
      frontAt,
    }),
  );
  return rig;
};

test('the same drag across the picture turns the same on every screen', () => {
  const turned = (height: number) => {
    const rig = limited();
    rig.orbit(-0.2 * height, 0.05 * height, height);
    return rig.pose();
  };
  const small = turned(1000),
    large = turned(2160);
  assert.ok(Math.abs(small.yaw - large.yaw) < 1e-9 && Math.abs(small.pitch - large.pitch) < 1e-9);
  assert.ok(small.yaw - 0.2 > 0.2 && small.yaw - 0.2 < 0.6);
});

test('however the user drags and scrolls, the camera stays in front of the rack, above the desk and near it', () => {
  const rig = limited(),
    height = 1000;
  let last = rig.pose();
  for (let index = 0; index < 4000; index += 1) {
    const way = (wave: number) => Math.sin(index / wave) * 60,
      kind = Math.floor(index / 37) % 3;
    if (kind === 0) rig.orbit(way(90), way(140), height);
    else if (kind === 1) rig.pan(way(120), way(70), height);
    else rig.zoom(way(50) * 4);
    const pose = rig.pose();
    const { x, y, z } = rig.camera.position;
    assert.ok(Math.abs(pose.yaw) <= 1.4 + 1e-9 && y > -52, `step ${index}`);
    assert.ok(z >= frontAt(x, y), `step ${index}: the camera is ${frontAt(x, y) - z} mm inside`);
    assert.ok(
      new THREE.Box3(new THREE.Vector3(-350.1, -40.1, -250.1), new THREE.Vector3(700.1, 450.1, 300.1)).containsPoint(
        pose.target,
      ),
    );
    assert.ok(Math.abs(pose.yaw - last.yaw) < 0.2 && Math.abs(pose.pitch - last.pitch) < 0.5, `step ${index} jumps`);
    last = pose;
  }
});

test('a pose beyond the limits is not pulled back, but only lets the user come back', () => {
  const rig = limited();
  rig.setPose({ ...rig.pose(), yaw: 2 });
  rig.orbit(-50, 0, 1000);
  assert.equal(rig.pose().yaw, 2);
  rig.orbit(50, 0, 1000);
  assert.ok(rig.pose().yaw < 2);
});

test('from the side, scrolling closer brings the camera round to the front', () => {
  const rig = limited();
  for (let index = 0; index < 60; index += 1) rig.orbit(-30, 0, 1000);
  const side = rig.pose();
  let last = side;
  for (let index = 0; index < 40; index += 1) {
    rig.zoom(-60);
    const pose = rig.pose();
    assert.ok(Math.abs(pose.yaw - last.yaw) < 0.25, `turns by ${pose.yaw - last.yaw} at once`);
    last = pose;
  }
  assert.ok(
    side.yaw > 1.1 && last.yaw < side.yaw - 0.1 && last.distance < side.distance / 2,
    `${side.yaw} ${last.yaw} ${last.distance}`,
  );
});

test('the camera is where its pose says before anybody has set one, as a module may be held while the view still loads', () => {
  let changes = 0;
  const { camera, pose, setPose } = createCameraRig(() => (changes += 1)),
    seen = camera.matrixWorld.clone();
  assert.equal(changes, 0);
  assert.ok(Math.abs(camera.position.distanceTo(pose().target) - pose().distance) < 1e-6);
  setPose(pose());
  assert.deepEqual(camera.matrixWorld.toArray(), seen.toArray());
});
