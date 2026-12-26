import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCableStand } from './cableStand.ts';

const colors = ['#75e1ba', '#fd985f', '#83bbff'];

test('a cable that is taken and hung up again leaves the holder as it was, and it comes to rest', () => {
  const stand = createCableStand(colors),
    seat = stand.plug(colors[1]!)!.position.clone();
  assert.equal(stand.step(1 / 60, true), false);
  assert.equal(stand.show({ pointed: null, taken: colors[1]! }), true);
  assert.equal(stand.show({ pointed: null, taken: colors[1]! }), false);
  assert.equal(stand.step(1 / 60, true), true);
  stand.show({ pointed: null, taken: null });
  let frames = 0;
  while (stand.step(1 / 60, true)) assert.ok(++frames < 60 * 5, 'the cables never hang still');
  assert.ok(stand.plug(colors[1]!)!.position.distanceTo(seat) < 1e-6);
});

test('without animation everything is in its place after one step', () => {
  const stand = createCableStand(colors);
  stand.show({ pointed: null, taken: colors[0]! });
  stand.show({ pointed: colors[2]!, taken: null });
  stand.step(1 / 60, false);
  assert.equal(stand.step(1 / 60, false), false);
});

test('the cable under the pointer is the one that is taken, also seen from the side', () => {
  const stand = createCableStand(colors);
  for (const yaw of [-0.5, 0, 0.34, 0.7])
    for (const color of colors) {
      const at = stand.plug(color)!.position.add(new THREE.Vector3(0, -45, 0)),
        from = at.clone().add(new THREE.Vector3(Math.sin(yaw), 0.2, Math.cos(yaw)).multiplyScalar(900));
      const ray = new THREE.Ray(from, at.clone().sub(from).normalize());
      assert.equal(stand.pick(ray, Infinity)?.color, color, `seen at ${yaw}`);
      assert.equal(stand.pick(ray, 500), null);
    }
});
