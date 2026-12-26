import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { pickCables, type PickCable } from './cablePicker.ts';

const up = new THREE.Vector3(0, 0, 1),
  PIXEL = 0.001;
const cable = (id: string, x: number, z = 40): PickCable => ({
  id,
  centers: Array.from({ length: 21 }, (_, index) => new THREE.Vector3(x, -index * 10, z)),
  plugs: {
    from: { position: new THREE.Vector3(x, 0, 0), normal: up },
    to: { position: new THREE.Vector3(x, -200, 0), normal: up },
  },
});
const down = (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x, y, 1000), new THREE.Vector3(0, 0, -1));
const open = () => false;

test('a cable is found from up to eight pixels beside it, the closest one first', () => {
  const cables = [cable('a', 0), cable('b', 14)];
  assert.deepEqual(
    [
      pickCables(down(0.5, -95), PIXEL, cables, open).cable?.cableId,
      pickCables(down(0.5, -95), PIXEL, cables, open).cable?.exact,
    ],
    ['a', true],
  );
  const beside = pickCables(down(8, -95), PIXEL, cables, open).cable!;
  assert.deepEqual([beside.cableId, beside.exact], ['b', false]);
  assert.equal(pickCables(down(-8, -95), PIXEL, cables, open).cable!.cableId, 'a');
  assert.equal(pickCables(down(-12, -95), PIXEL, cables, open).cable, null);
});

test('a plug is found by its body and tells which end it is', () => {
  const { plug } = pickCables(down(2, -200), PIXEL, [cable('a', 0)], open);
  assert.deepEqual([plug?.cableId, plug?.side, plug?.exact], ['a', 'to', true]);
  assert.equal(pickCables(down(0, -100), PIXEL, [cable('a', 0)], open).plug, null);
});

test('each plug of a stack can be pointed at from the side', () => {
  const at = (z: number, exit?: THREE.Vector3) => ({ position: new THREE.Vector3(0, 0, z), normal: up, exit });
  const cables: PickCable[] = [
    { ...cable('low', 300), plugs: { from: at(0, new THREE.Vector3(0, -1, 0)), to: at(-900) } },
    { ...cable('high', 300), plugs: { from: at(13), to: at(-900) } },
  ];
  const fromSide = (z: number) =>
    pickCables(new THREE.Ray(new THREE.Vector3(1000, 0, z), new THREE.Vector3(-1, 0, 0)), PIXEL, cables, open).plug
      ?.cableId;
  assert.equal(fromSide(4), 'low');
  assert.equal(fromSide(28), 'high');
});

test('what stands in front hides a cable', () => {
  assert.equal(pickCables(down(0, -95), PIXEL, [cable('a', 0)], distance => distance > 900).cable, null);
});
