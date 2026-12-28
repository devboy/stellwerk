import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createBoxGrid } from './boxGrid.ts';
import { routeCable, type CableAnchor } from './cableRoute.ts';
import { amongNeighbours, barSolid, type BoundedObstacle, type Obstacle } from './obstacles.ts';
import { partSolids } from './partObstacles.ts';
import type { PickPanel } from './picker.ts';

/** The same numbers on every run. */
function numbers(seed: number) {
  let state = seed;
  return (from: number, to: number) => {
    state = (state * 48271) % 2147483647;
    return from + (state / 2147483647) * (to - from);
  };
}

/** Rows of leaning panels full of knobs, round and turned square ones, side by side as racks have them. */
function rackFronts(count: number, seed: number): PickPanel[] {
  const random = numbers(seed);
  return Array.from({ length: count }, (_, at) => {
    const object = new THREE.Group(),
      width = random(20, 90);
    object.position.set((at % 20) * 60 - 600, Math.floor(at / 20) * 130, Math.floor(at / 20) * -40);
    object.rotation.set(-0.35, random(-0.1, 0.1), 0);
    object.updateMatrixWorld(true);
    const sites = Array.from({ length: 8 }, (_, id) => ({
      kind: 'control',
      id: `${id}`,
      x: random(4, width - 4),
      y: random(-124, -4),
      base: 2,
      volume: {
        shape: id % 3 ? 'round' : 'box',
        width: random(6, 18),
        height: random(6, 18),
        depth: random(6, 20),
        angleDeg: random(0, 90),
      },
    }));
    return { instanceId: `${at}`, object, width, height: 128, sites } as unknown as PickPanel;
  });
}

/** Plugs standing out of those fronts, many close enough together to hand a point on to one another. */
function plugBars(count: number, seed: number): BoundedObstacle[] {
  const random = numbers(seed);
  return Array.from({ length: count }, () => {
    const from = new THREE.Vector3(random(-600, 600), random(-120, 260), random(-40, 40));
    return barSolid(from, from.clone().add(new THREE.Vector3(random(-3, 3), random(2, 8), random(10, 25))), 4);
  });
}

/** Every panel asked for every point. */
const all: typeof createBoxGrid = boxes => {
  const every = boxes.map((_, index) => index);
  return { near: () => every };
};
const inTurn = (solids: readonly Obstacle[]): Obstacle => ({
  pushOut: (point, radius) => solids.forEach(solid => solid.pushOut(point, radius)),
});

test('looking only near a point moves it to exactly where asking everything would', () => {
  const panels = rackFronts(60, 7),
    bars = plugBars(400, 11);
  const near = [partSolids(panels), amongNeighbours(bars)],
    every = [partSolids(panels, all), inTurn(bars)];
  const random = numbers(3);
  let moved = 0;
  for (let at = 0; at < 20_000; at += 1) {
    const point = { x: random(-650, 650), y: random(-140, 280), z: random(-70, 70) },
      one = { ...point },
      other = { ...point },
      radius = [4, 11.2, 18.4][at % 3]!;
    for (const solid of near) solid.pushOut(one, radius);
    for (const solid of every) solid.pushOut(other, radius);
    assert.deepEqual(one, other);
    if (one.x !== point.x || one.y !== point.y || one.z !== point.z) moved += 1;
  }
  assert.ok(moved > 500, `only ${moved} points met anything`);
});

test('cables come to rest along exactly the same line', () => {
  const panels = rackFronts(60, 23),
    bars = plugBars(300, 29),
    random = numbers(31);
  const jack = (): CableAnchor => {
    const panel = panels[Math.floor(random(0, panels.length))]!;
    return {
      position: panel.object.localToWorld(new THREE.Vector3(random(4, 16), random(-120, -8), 6)),
      normal: new THREE.Vector3(0, 0, 1).transformDirection(panel.object.matrixWorld),
    };
  };
  for (let cable = 0; cable < 16; cable += 1) {
    const from = jack(),
      to = jack();
    assert.deepEqual(
      routeCable(from, to, cable, [partSolids(panels), amongNeighbours(bars)]),
      routeCable(from, to, cable, [partSolids(panels, all), inTurn(bars)]),
    );
  }
});

test('a point is asked of the few solids around it, however many there are', context => {
  let asked = 0;
  const bars = plugBars(1000, 41).map(bar => ({
    bounds: bar.bounds,
    pushOut: (point: { x: number; y: number; z: number }, radius: number) => {
      asked += 1;
      bar.pushOut(point, radius);
    },
  }));
  const panels = context.mock.method(THREE.Box3.prototype, 'containsPoint');
  const solids = [amongNeighbours(bars), partSolids(rackFronts(300, 43))],
    random = numbers(47);
  for (let at = 0; at < 1000; at += 1) {
    const point = { x: random(-600, 600), y: random(-120, 260), z: random(-40, 40) };
    for (const solid of solids) solid.pushOut(point, 4);
  }
  assert.ok(asked < 5000, `${asked} plugs asked of 1000 points`);
  assert.ok(panels.mock.callCount() < 6000, `${panels.mock.callCount()} panels asked of 1000 points`);
});
