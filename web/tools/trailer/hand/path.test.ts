import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seeded } from '../chance.ts';
import { framesFor, pathOf, type Path, type Reach } from './path.ts';

const BOUNDS = { width: 1280, height: 720 };
const hop: Reach = { from: { x: 100, y: 100 }, to: { x: 260, y: 180 }, arrive: 90, width: 30, carrying: false };
const long: Reach = { ...hop, to: { x: 1100, y: 600 }, arrive: 120 };

const way = (reach: Reach, seed = 'shot') => pathOf(reach, BOUNDS, seeded(seed));
const samples = (path: Path) => Array.from({ length: path.end - path.start + 1 }, (_, i) => path.at(path.start + i));
const speeds = (path: Path) =>
  samples(path)
    .slice(1)
    .map((point, i) => {
      const before = path.at(path.start + i);
      return Math.hypot(point.x - before.x, point.y - before.y);
    });

test('arrives on the given frame and point, not before', () => {
  for (const reach of [hop, long]) {
    const path = way(reach);
    assert.equal(path.end, reach.arrive);
    assert.ok(Math.hypot(path.at(reach.arrive).x - reach.to.x, path.at(reach.arrive).y - reach.to.y) < 1e-9);
    assert.ok(Math.hypot(path.at(reach.arrive - 4).x - reach.to.x, path.at(reach.arrive - 4).y - reach.to.y) > 0.05);
    assert.deepEqual(path.at(path.start), reach.from);
  }
});

test('a short hop starts and ends at rest and speeds up once', () => {
  const speed = speeds(way(hop)),
    peak = speed.indexOf(Math.max(...speed));
  assert.ok(speed[0]! < speed[peak]! / 20 && speed.at(-1)! < speed[peak]! / 20);
  speed.slice(1).forEach((value, i) => assert.ok(i < peak ? value >= speed[i]! : value <= speed[i]!, `at ${i}`));
});

test('the same seed gives the same way, another seed another', () => {
  assert.deepEqual(samples(way(long, 'a')), samples(way(long, 'a')));
  assert.notDeepEqual(samples(way(long, 'a')), samples(way(long, 'b')));
});

test('further, smaller and loaded moves take longer', () => {
  assert.ok(framesFor(800, 30, false, 0.5) > framesFor(200, 30, false, 0.5));
  assert.ok(framesFor(400, 10, false, 0.5) > framesFor(400, 60, false, 0.5));
  assert.ok(framesFor(400, 30, true, 0.5) > framesFor(400, 30, false, 0.5));
});

test('stays inside the picture along its edges', () => {
  for (const seed of ['a', 'b', 'c', 'd'])
    for (const point of samples(way({ ...long, from: { x: 3, y: 3 }, to: { x: 1277, y: 4 } }, seed))) {
      assert.ok(point.x >= 0 && point.x <= BOUNDS.width && point.y >= 0 && point.y <= BOUNDS.height);
    }
});
