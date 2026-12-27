import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { covers, placedOpacity } from './fadeRule.ts';

const box = (x: number, y: number, z: number, width: number, height: number, depth: number) =>
  new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(width, height, depth));
/** A camera at a place, looking at the desk. */
function view(x: number, y: number, z: number) {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(x, y, z);
  camera.lookAt(0, 150, 0);
  camera.updateMatrixWorld();
  return camera.matrixWorldInverse;
}

const rack = box(0, 200, 0, 500, 400, 300),
  device = box(500, 40, 100, 300, 80, 250),
  speaker = box(-1280, 300, -440, 280, 600, 300),
  plant = box(-1900, 0, -400, 700, 1400, 700);
const room = { minX: -2700, maxX: 2700, minZ: -600, maxZ: 6000 };

test('what stands beside the desk in the picture stays, however near the camera it comes', () => {
  for (const eye of [view(0, 700, 2000), view(0, 2500, 800), view(900, 700, 1900)])
    for (const thing of [speaker, plant]) assert.equal(covers(eye, thing, [rack, device], false), false);
});

test('what stands before a rack or a device goes, and what is behind them does not', () => {
  const side = view(-3200, 500, -700);
  assert.equal(covers(side, speaker, [rack, device], false), true);
  assert.equal(covers(view(3200, 500, 700), speaker, [rack, device], false), false);
});

test('a thing returns a little later than it left, so that it does not blink at the edge', () => {
  /** A post before the rack, moved aside step by step. */
  const gone = (x: number, was: boolean) => covers(view(0, 200, 2000), box(x, 200, 1000, 40, 400, 40), [rack], was);
  const steps = Array.from({ length: 200 }, (_, index) => index * 2);
  const leaves = steps.find(x => !gone(x, false))!,
    returns = steps.find(x => !gone(x, true))!;
  assert.ok(returns > leaves + 5, `${leaves} ${returns}`);
});

test('a wall the camera looks through goes, softly, and only that one; what hangs over the desk goes from above', () => {
  const eye = (x: number, y = 700) => new THREE.Vector3(x, y, 2000);
  assert.equal(placedOpacity({ wall: 'right' }, eye(3000), room), 0);
  assert.equal(placedOpacity({ wall: 'left' }, eye(3000), room), 1);
  const half = placedOpacity({ wall: 'right' }, eye(2775), room);
  assert.ok(half > 0 && half < 1, `${half}`);
  assert.equal(placedOpacity({ under: 2470 }, eye(0), room), 1);
  assert.equal(placedOpacity({ under: 2470 }, eye(0, 2600), room), 0);
});
