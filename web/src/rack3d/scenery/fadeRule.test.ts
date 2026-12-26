import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { opacityOf, type Fading, type Surroundings } from './fadeRule.ts';

const box = (x: number, y: number, z: number, width: number, height: number, depth: number) =>
  new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(width, height, depth));
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const surroundings: Surroundings = {
  room: { minX: -2700, maxX: 2700, minZ: -600, maxZ: 6000 },
  subject: box(0, 150, 200, 2000, 300, 900),
};
const target = at(0, 150, 0);
const lamp = box(1500, 0, 600, 300, 1400, 300),
  behind = box(-900, 100, -400, 260, 370, 250);
const seen = (how: Fading, thing: THREE.Box3, eye: THREE.Vector3) => opacityOf(how, thing, eye, target, surroundings);

test('from the front everything beside and behind the desk is whole', () => {
  const eye = at(0, 700, 2000);
  for (const thing of [lamp, behind]) assert.equal(seen({ sight: true }, thing, eye), 1);
  for (const wall of ['back', 'front', 'left', 'right'] as const) assert.equal(seen({ wall }, lamp, eye), 1);
});

test('what comes to stand in the line of sight fades, and is back when it has left', () => {
  const beside = (z: number) => seen({ sight: true }, lamp, at(3200, 500, z));
  assert.equal(beside(600), 0);
  assert.equal(seen({ sight: true }, lamp, at(1500, 500, 5000)), 1);
  const ways = Array.from({ length: 40 }, (_, index) => beside(600 + index * 100));
  assert.ok(
    ways.some(opacity => opacity > 0.1 && opacity < 0.9),
    'softly',
  );
});

test('a wall the camera looks through goes, softly, and only that one', () => {
  const thing = box(2690, 0, 1000, 20, 70, 6000);
  assert.equal(seen({ wall: 'right' }, thing, at(3000, 700, 2000)), 0);
  assert.equal(seen({ wall: 'left' }, thing, at(3000, 700, 2000)), 1);
  const half = seen({ wall: 'right' }, thing, at(2775, 700, 2000));
  assert.ok(half > 0 && half < 1, `${half}`);
});

test('what the camera looks at is never in its way, and what hangs over the desk goes from above', () => {
  assert.equal(opacityOf({ sight: true }, lamp, at(3200, 500, 600), at(1500, 200, 600), surroundings), 1);
  const cloud = box(0, 2500, 2000, 1200, 60, 2700);
  assert.equal(seen({ under: 2470 }, cloud, at(0, 700, 2000)), 1);
  assert.equal(seen({ under: 2470 }, cloud, at(0, 2600, 2000)), 0);
});
