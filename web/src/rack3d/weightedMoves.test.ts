import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createWeightedMoves, type MoveKind } from './weightedMoves.ts';

const FRAME = 1 / 120;
function setUp() {
  const rack = new THREE.Group(),
    air = new THREE.Group(),
    module = new THREE.Group(),
    moves = createWeightedMoves(),
    body = { group: module, middle: new THREE.Vector3(35, -64, 0) };
  rack.rotation.x = -0.4;
  rack.position.set(10, 20, 30);
  rack.add(module);
  const put = (parent: THREE.Object3D, at: [number, number, number], kind: MoveKind, guest: boolean) => {
    moves.leaves('m', body);
    parent.add(module);
    module.position.set(...at);
    module.quaternion.identity();
    moves.placed('m', body, kind, guest);
  };
  const seen = () => module.getWorldPosition(new THREE.Vector3());
  return { rack, air, module, moves, put, seen };
}

test('a module goes on from where it is seen, also into another part of the case', () => {
  const { rack, air, moves, put, seen } = setUp();
  let last = seen();
  const follow = (frames: number) => {
    for (let i = 0; i < frames; i += 1) {
      moves.step(FRAME, true);
      const now = seen();
      assert.ok(now.distanceTo(last) < 45, `it jumped by ${now.distanceTo(last)} mm`);
      last = now;
    }
  };
  put(air, [200, 150, 300], 'offered', true);
  follow(9);
  put(air, [260, 150, 300], 'offered', true);
  follow(4);
  put(rack, [120, 0, 0], 'lands', false);
  follow(240);
  assert.ok(seen().distanceTo(new THREE.Vector3(120, 0, 0).applyMatrix4(rack.matrixWorld)) < 1e-6);
  assert.equal(moves.step(FRAME, true), false);
});

test('a module that lands never goes into the rail', () => {
  const { rack, module, moves, put } = setUp();
  put(rack, [0, 0, 26], 'offered', true);
  for (let i = 0; i < 240; i += 1) moves.step(FRAME, true);
  put(rack, [0, 0, 0], 'lands', false);
  let deepest = Infinity;
  for (let i = 0; i < 240; i += 1) {
    moves.step(FRAME, true);
    deepest = Math.min(deepest, module.position.z);
  }
  assert.ok(deepest > -1e-6, `it went ${-deepest} mm too deep`);
  assert.ok(Math.abs(module.position.z) < 1e-6);
});

test('without animations everything is in its place at once', () => {
  const { rack, module, moves, put } = setUp();
  put(rack, [70, -10, 16], 'offered', true);
  moves.step(FRAME, false);
  assert.ok(module.position.distanceTo(new THREE.Vector3(70, -10, 16)) < 1e-6);
});

test('a module that lands comes over its place a little out, and then goes in', () => {
  const { rack, module, moves, put } = setUp();
  put(rack, [200, 0, 0], 'offered', true);
  for (let i = 0; i < 240; i += 1) moves.step(FRAME, true);
  put(rack, [0, 0, 0], 'lands', false);
  let proud = 0;
  for (let i = 0; i < 360; i += 1) {
    moves.step(FRAME, true);
    if (Math.abs(module.position.x) > 30) proud = Math.max(proud, module.position.z);
  }
  assert.ok(proud > 3, `it came in flat, ${proud} mm out at most`);
  assert.ok(module.position.length() < 1e-6, 'it is not in its place');
});
