import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { focusLayout } from '../design/layouts/focusLayout.ts';
import {
  closeLimits,
  inRoom,
  limitsAt,
  movedPose,
  roomLimits,
  seenFrom,
  type CameraLimits,
  type CloseShot,
  type Room,
} from './cameraLimits.ts';
import type { CameraPose } from './cameraRig.ts';

const ASPECT = 1.6,
  WORDS = 0.22;
/** 2 HP, 20 HP and a mixer of 60 HP, each with something patched into it. */
const shots = [2, 20, 60].map(hp => {
  const size = { width: hp * 5.08, height: 128.5 },
    { shot, standings } = focusLayout({
      id: 'focus',
      size,
      sources: [{ id: 'in', size: { width: 100, height: 128.5 }, at: 0 }],
      destinations: [],
      center: new THREE.Vector3(40, 200, 500),
      aspect: ASPECT,
      words: WORDS,
    }),
    half = new THREE.Vector3(size.width / 2, size.height / 2, 0),
    { position } = standings.get('focus')!;
  return {
    hp,
    pose: shot,
    face: new THREE.Box3(position.clone().sub(half), position.clone().add(half)),
  } satisfies CloseShot & { hp: number };
});

/** Where the face lies in the picture, from -1 to 1. */
function seen(pose: CameraPose, { face }: CloseShot) {
  const camera = new THREE.PerspectiveCamera(pose.fov, ASPECT, 1, 10000);
  camera.position.copy(pose.target).add(new THREE.Vector3(0, 0, pose.distance));
  camera.lookAt(pose.target);
  camera.updateMatrixWorld(true);
  const [a, b] = [face.min, face.max].map(corner => corner.clone().project(camera));
  return { left: a!.x, right: b!.x, bottom: a!.y, top: b!.y };
}

test('a module is framed straight on in the middle of the picture beside the words, and fills it', () => {
  for (const shot of shots) {
    const { left, right, bottom, top } = seen(shot.pose, shot);
    assert.equal(shot.pose.yaw + shot.pose.pitch, 0);
    assert.ok(Math.abs((left + right) / 2 - WORDS) < 1e-3, `${shot.hp} HP is off centre`);
    assert.ok((top - bottom) / 2 > 0.74 || (right - left) / 2 > 0.55 * (1 - WORDS), `${shot.hp} HP is small`);
  }
});

const often = (times: number, step: (pose: CameraPose) => CameraPose, from: CameraPose) =>
  Array.from({ length: times }).reduce<CameraPose>(step, from);
const zoomed = (limits: CameraLimits, by: number, from: CameraPose) => often(200, pose => limits.zoom(pose, by), from);

test('in focus the camera zooms from a little back to close enough to read, and comes back to the framing', () => {
  for (const shot of shots) {
    const limits = closeLimits(shot),
      near = zoomed(limits, -0.1, shot.pose),
      far = zoomed(limits, 0.1, shot.pose);
    assert.ok(shot.pose.distance / near.distance >= 3 - 1e-6 && seenFrom(near) >= 40, `${shot.hp} HP near`);
    assert.ok(Math.abs(far.distance / shot.pose.distance - 1.2) < 1e-3, `${shot.hp} HP far`);
    const back = limits.within(near, shot.pose);
    assert.ok(back.target.distanceTo(shot.pose.target) < 1e-6);
  }
});

test('however the user drags in focus, the module stays in the picture and straight on, and at full zoom its ends are reached', () => {
  for (const shot of shots) {
    const limits = closeLimits(shot),
      near = zoomed(limits, -0.1, shot.pose);
    for (const [from, right, down] of [shot.pose, near, zoomed(limits, 0.1, shot.pose)].flatMap(pose =>
      [-1, 1].flatMap(right => [-1, 1].map(down => [pose, right, down] as const)),
    )) {
      const pose = often(100, at => limits.turn(at, right * 0.05, down * 0.05), from),
        { left, right: end, bottom, top } = seen(pose, shot);
      assert.ok(left < 1 && end > -1 + 2 * WORDS && bottom < 1 && top > -1, `${shot.hp} HP is out of sight`);
      assert.equal(pose.yaw + pose.pitch, 0);
    }
    const lowest = often(100, at => limits.pan(at, 0, -0.05), near);
    assert.ok(seen(lowest, shot).bottom > -1, `${shot.hp} HP: the lower end stays out of reach`);
  }
});

test('a pose inside, behind or below the rack is no place to come back to', () => {
  const room = {
    around: new THREE.Box3(),
    deskY: -50,
    farthest: 2600,
    frontAt: () => 300,
  };
  const pose = { target: new THREE.Vector3(0, 200, 300), yaw: 0.2, pitch: 0.2, distance: 1200, fov: 38 };
  assert.ok(inRoom(pose, room));
  for (const useless of [{ yaw: Math.PI }, { pitch: -1 }, { distance: 20 }, { distance: 4000 }])
    assert.ok(!inRoom({ ...pose, ...useless }, room), JSON.stringify(useless));
});

test('limits are measured from the front of a rack, wherever it stands on the desk', () => {
  const room: Room = {
      around: new THREE.Box3(new THREE.Vector3(-300, -100, -200), new THREE.Vector3(300, 300, 100)),
      deskY: -100,
      farthest: 2600,
      frontAt: () => 100,
    },
    stands = new THREE.Matrix4().makeRotationY(Math.PI / 6).setPosition(900, 0, -250);
  const own = roomLimits(room),
    moved = limitsAt(own, stands);
  const pose: CameraPose = { target: new THREE.Vector3(), yaw: 0, pitch: 0.2, distance: 900, fov: 38 };
  // Turned as far as it goes, the camera is as far round the turned rack as around one that faces front.
  const most = often(200, from => own.turn(from, -0.1, 0), pose),
    turned = often(200, from => moved.turn(from, -0.1, 0), movedPose(pose, stands));
  assert.ok(Math.abs(turned.yaw - most.yaw - Math.PI / 6) < 1e-6);
  assert.ok(turned.target.distanceTo(movedPose(most, stands).target) < 1e-6);
});
