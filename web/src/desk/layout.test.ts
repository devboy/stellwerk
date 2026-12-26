import assert from 'node:assert/strict';
import test from 'node:test';
import { freePlace } from '../model/desk/freePlace.ts';
import { inMillimetres, inSteps, obstaclesOf, outlinesOf, placeAt, whyNot, type Standing } from './layout.ts';
import { fits } from '../model/desk/fit.ts';

const standing = (id: string, x: number, z = 0): Standing => ({
  thing: { id, gear: 'a/b', place: { x: 0, z: 0 } },
  name: id,
  size: { width: 300, depth: 200 },
  beside: null,
  place: { x, z },
});

test('a kept place counts in grid steps and comes back as it was', () => {
  assert.deepEqual(inMillimetres({ x: 20, z: -2, turn: 3 }), { x: 500, z: -50, turn: 3 });
  assert.deepEqual(inSteps(inMillimetres({ x: 20, z: -2 })), { x: 20, z: -2 });
  assert.deepEqual(placeAt({ x: 0, z: 0, turn: 1 }, { x: 512, z: -38 }), { x: 500, z: -50, turn: 1 });
});

test('a thing must not stand on another or beyond the largest desk', () => {
  const first = standing('rack', 0),
    octa = standing('octa', 400);
  assert.equal(whyNot(standing('boum', 200), [first, octa]), 'Too close to the rack');
  assert.equal(whyNot(standing('octa', 500), [first, octa]), null, 'its own old place does not count');
  assert.equal(whyNot(standing('boum', 4000), [first, octa]), 'The desk does not reach that far');
});

test('what lies beside a case takes its place on the desk, and turns with the rack', () => {
  const rack: Standing = {
      ...standing('rack', 0),
      thing: { id: 'rack', rack: 'rack', place: { x: 0, z: 0 } },
      beside: { minX: 200, maxX: 450, minZ: -100, maxZ: 100 },
    },
    size = { width: 300, depth: 200 };
  assert.equal(whyNot(standing('boum', 500), [rack]), 'Too close to the rack');
  const place = freePlace(size, false, obstaclesOf([rack]))!;
  for (const taken of outlinesOf(rack)) assert.ok(fits(outlinesOf({ size, beside: null, place })[0]!, taken));
  const [, strip] = outlinesOf({ ...rack, place: { x: 0, z: 0, turn: 12 } });
  assert.ok(
    strip!.every(corner => corner.x < -199),
    'half a turn brings it to the left',
  );
});
