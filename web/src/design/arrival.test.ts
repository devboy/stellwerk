import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { arrivalAt, ARRIVAL_SECONDS } from './arrival.ts';

test('the arrival ends exactly in the view it leads to, and never leaves it dark', () => {
  const to = { target: new THREE.Vector3(10, 160, 60), yaw: 0.3, pitch: 0.24, distance: 1010, fov: 38 };
  for (const seconds of [ARRIVAL_SECONDS, ARRIVAL_SECONDS + 5]) {
    const { shot, dusk } = arrivalAt(seconds, to);
    assert.deepEqual(dusk, { room: 1, rack: 1 });
    assert.ok(
      shot.target.equals(to.target) &&
        shot.yaw === to.yaw &&
        shot.pitch === to.pitch &&
        Math.abs(shot.distance - to.distance) < 1e-9,
    );
  }
  let last = 0;
  for (let step = 0; step <= 28; step += 1) {
    const { shot, dusk } = arrivalAt(step / 10, to);
    assert.ok(
      shot.distance >= last && dusk.rack >= dusk.room,
      'it only ever draws back, and the rack is lit before the room',
    );
    last = shot.distance;
  }
});
