import assert from 'node:assert/strict';
import test from 'node:test';
import { inMillimetres, type Standing } from './layout.ts';
import { inTheWay, studioStanding } from './studio.ts';

const rack: Standing = {
  thing: { id: 'rack', rack: 'rack', place: { x: 0, z: 0 } },
  name: 'Night Shift',
  size: { width: 500, depth: 300 },
  beside: null,
  place: inMillimetres({ x: 0, z: 0 }),
};

test('a desk nothing was said about has all of the studio where it steps aside, in nobody’s way', () => {
  const studio = studioStanding([rack], []);
  assert.deepEqual(
    studio.map(item => item.thing.id),
    ['studio:plant', 'studio:lamp', 'studio:cactus', 'studio:headphones', 'studio:holder'],
  );
  assert.deepEqual(inTheWay([rack], studio), [rack]);
});

test('what was put somewhere stands there and takes its room, what was taken off is not there', () => {
  const studio = studioStanding(
    [rack],
    [
      { kind: 'plant', place: { x: -20, z: 4 } },
      { kind: 'lamp', off: true },
    ],
  );
  const plant = studio.find(item => item.studio === 'plant')!;
  assert.deepEqual([plant.place.x, plant.place.z, plant.placed], [-500, 100, true]);
  assert.ok(!studio.some(item => item.studio === 'lamp'));
  assert.deepEqual(inTheWay([rack], studio), [rack, plant]);
});
