import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCableStand } from './cableStand.ts';
import { PALETTE } from '../model/cableColor.ts';
import { HUNG_MM } from '../model/desk/studio.ts';

const colors = ['#75e1ba', '#fd985f', '#83bbff'];
const cable = (color: string) => ({ color, lead: 'patch' as const });

test('a cable that is taken and hung up again leaves the holder as it was, and it comes to rest', () => {
  const stand = createCableStand(colors),
    seat = stand.plug(colors[1]!, 'patch')!.position.clone();
  assert.equal(stand.step(1 / 60, true), false);
  assert.equal(stand.show({ pointed: null, taken: cable(colors[1]!) }), true);
  assert.equal(stand.show({ pointed: null, taken: cable(colors[1]!) }), false);
  assert.equal(stand.step(1 / 60, true), true);
  stand.show({ pointed: null, taken: null });
  let frames = 0;
  while (stand.step(1 / 60, true)) assert.ok(++frames < 60 * 5, 'the cables never hang still');
  assert.ok(stand.plug(colors[1]!, 'patch')!.position.distanceTo(seat) < 1e-6);
});

test('without animation everything is in its place after one step', () => {
  const stand = createCableStand(colors);
  stand.show({ pointed: null, taken: cable(colors[0]!) });
  stand.show({ pointed: cable(colors[2]!), taken: null });
  stand.step(1 / 60, false);
  assert.equal(stand.step(1 / 60, false), false);
});

test('the cable under the pointer is the one that is taken, also seen from the side', () => {
  const stand = createCableStand(colors);
  for (const yaw of [-0.5, 0, 0.34, 0.7])
    for (const color of colors) {
      const at = stand.plug(color, 'patch')!.position.add(new THREE.Vector3(0, -45, 0)),
        from = at.clone().add(new THREE.Vector3(Math.sin(yaw), 0.2, Math.cos(yaw)).multiplyScalar(900));
      const ray = new THREE.Ray(from, at.clone().sub(from).normalize());
      assert.equal(stand.pick(ray, Infinity)?.color, color, `seen at ${yaw}`);
      assert.equal(stand.pick(ray, 500), null);
    }
});

test('with pins on the desk a clip lead of each colour is told from the cables and from the other leads', () => {
  const stand = createCableStand(PALETTE);
  stand.arrange(null, 0, { apart: true, clips: true });
  stand.step(1 / 60, false);
  for (const [lead, below] of [
    ['patch', -45],
    ['clip', -8],
  ] as const)
    for (const color of PALETTE) {
      const at = stand.plug(color, lead)!.position.add(new THREE.Vector3(0, below, 0));
      // From ahead and, as one mostly looks at it, from above and a little to the right.
      for (const [yaw, rise] of [
        [0, 0],
        [0.34, 0.4],
      ] as const) {
        const from = at.clone().add(new THREE.Vector3(Math.sin(yaw), rise, Math.cos(yaw)).multiplyScalar(900)),
          found = stand.pick(new THREE.Ray(from, at.clone().sub(from).normalize()), Infinity);
        assert.deepEqual([found?.color, found?.lead], [color, lead], `seen at ${yaw}`);
      }
    }
});

test('with clip leads the holder stays within the room a rack leaves beside it', () => {
  const stand = createCableStand(PALETTE);
  stand.arrange(null, 0, { apart: true, clips: true });
  const { x } = stand.bounds().getSize(new THREE.Vector3());
  assert.ok(x <= HUNG_MM, `${x} mm`);
});
