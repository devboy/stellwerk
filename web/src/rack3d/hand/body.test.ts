import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createHandBody, type HandAim } from './body.ts';

const FRAME = 1 / 60;
const aim = (across: number, up: number, depth = 1500): HandAim => ({
  across,
  up,
  depth,
  turn: new THREE.Quaternion(),
});
/** Where the held point is seen, as the aim says where the pointer is. */
const seen = ({ point }: { point: THREE.Vector3 }) => ({ across: point.x / -point.z, up: point.y / -point.z });

test('what was off when it was taken closes in on the pointer and never goes past it', () => {
  const hand = createHandBody(),
    pointer = aim(0.1, -0.05, 1300);
  hand.take(new THREE.Vector3(-300, 200, -1700), new THREE.Quaternion(), pointer);
  let across = seen(hand).across,
    up = seen(hand).up;
  for (let i = 0; i < 240; i += 1) {
    hand.step(FRAME, pointer, 1.5, 0.5, true);
    const now = seen(hand);
    assert.ok(now.across >= across - 1e-9 && now.across <= pointer.across + 1e-6, 'went past across');
    assert.ok(now.up <= up + 1e-9 && now.up >= pointer.up - 1e-6, 'went past up');
    ({ across, up } = now);
  }
  assert.ok(Math.abs(across - pointer.across) < 1e-5 && Math.abs(up - pointer.up) < 1e-5);
});

test('however fast the pointer moves, the held point stays under it, and what hangs there tilts and comes to rest', () => {
  const hand = createHandBody();
  hand.take(new THREE.Vector3(0, 0, -1500), new THREE.Quaternion(), aim(0, 0));
  let tilted = 0;
  for (let i = 1; i <= 30; i += 1) {
    const pointer = aim(Math.sin(i / 3) * 0.3, i * 0.004);
    hand.step(FRAME, pointer, 1, 1, true);
    const now = seen(hand);
    assert.ok(Math.abs(now.across - pointer.across) < 1e-9 && Math.abs(now.up - pointer.up) < 1e-9);
    tilted = Math.max(tilted, hand.turn.angleTo(new THREE.Quaternion()));
  }
  assert.ok(tilted > 0.03 && tilted < 0.4, `tilted by ${tilted}`);
  const last = aim(Math.sin(10) * 0.3, 0.12);
  let moving = true;
  for (let i = 0; i < 600 && moving; i += 1) moving = hand.step(FRAME, last, 1, 1, true);
  assert.equal(moving, false);
  assert.ok(hand.turn.angleTo(new THREE.Quaternion()) < 1e-3);
});

test('without animations it is simply there', () => {
  const hand = createHandBody(),
    pointer = aim(0.2, 0.1, 900);
  hand.take(new THREE.Vector3(0, 0, -1500), new THREE.Quaternion(), aim(0, 0));
  assert.equal(hand.step(FRAME, pointer, 1, 1, false), false);
  assert.ok(hand.point.distanceTo(new THREE.Vector3(180, 90, -900)) < 1e-9);
});
