import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { CameraPose } from '../../rack3d/cameraRig.ts';
import type { ViewKit } from '../takeoverView.ts';
import { createSignalView } from './signalView.ts';
import { SIGNAL_VIEW, type SignalWorld } from './signalWorld.ts';

/** The view over a patch of two modules, which counts how often it asks for the next frame. */
function view() {
  let asked = 0,
    pose: CameraPose = { target: new THREE.Vector3(), yaw: 0, pitch: 0, distance: 1000, fov: 30 };
  const shown: number[] = [];
  const world = {
    read() {},
    empty: () => false,
    show: (_: number, seconds: number) => {
      shown.push(seconds);
    },
    step: () => false,
    bringForward() {},
    corners: () => [new THREE.Vector3(-100, 0, 0), new THREE.Vector3(100, 128, 0)],
  } as unknown as SignalWorld;
  const kit = {
    rig: {
      pose: () => ({ ...pose, target: pose.target.clone() }),
      setPose: (next: CameraPose) => {
        pose = next;
      },
    },
    director: { step: () => false },
    wake: () => {
      asked += 1;
    },
    viewport: () => ({ width: 1600, height: 1000 }),
    takeCamera: () => ({ ...pose }),
    cameraIsAway: () => false,
    rack: { stands: () => new THREE.Matrix4() },
  } as unknown as ViewKit;
  const signal = createSignalView(kit, () => world),
    rack = { project: {} as never, caseBounds: new THREE.Box3() };
  /** Runs frames for some seconds, and says how many of them asked for another and drew. */
  const run = (seconds: number, animated = true) => {
    let wanted = 0,
      drawn = 0;
    for (let frame = 0; frame < seconds * 60; frame += 1) {
      const before = asked,
        { redraw } = signal.step(1 / 60, animated);
      if (asked > before) wanted += 1;
      if (redraw) drawn += 1;
    }
    return { wanted, drawn };
  };
  return { signal, rack, run, shown, pose: () => pose };
}

test('the light keeps asking for frames as long as the world is open, and stops once it has closed', () => {
  const { signal, rack, run, shown } = view();
  assert.deepEqual(run(1), { wanted: 0, drawn: 0 });
  signal.enter(rack, true);
  run(5);
  assert.deepEqual(run(600), { wanted: 36000, drawn: 36000 });
  assert.ok(Math.abs(shown.at(-1)! - 605) < 0.001, `the light has run ${shown.at(-1)} s`);
  signal.leave(true);
  run(5);
  assert.deepEqual(run(5), { wanted: 0, drawn: 0 });
});

test('without animations it stands still', () => {
  const { signal, rack, run, shown } = view();
  signal.enter(rack, false);
  run(1, false);
  assert.deepEqual(run(2, false), { wanted: 0, drawn: 0 });
  assert.ok(shown.every(seconds => seconds === 0));
});

test('the modules leave the room under the bars to the line that says what is shown', () => {
  const { signal, rack, run, pose } = view();
  signal.enter(rack, false);
  run(2, false);
  const { target, distance, fov } = pose(),
    camera = new THREE.PerspectiveCamera(fov, 1600 / 1000);
  camera.position.copy(SIGNAL_VIEW.toward).multiplyScalar(distance).add(target);
  camera.up.copy(SIGNAL_VIEW.up);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  // The highest corner of the two modules, in pixels from the top of the picture.
  const top = ((1 - new THREE.Vector3(0, 128, 0).project(camera).y) / 2) * 1000;
  assert.ok(top >= 140, `the modules reach up to ${top} px`);
});

test('choosing cables moves nothing: the picture is framed the same with and without', () => {
  const { signal, rack, run, pose } = view();
  signal.enter(rack, false);
  run(2, false);
  const whole = pose();
  signal.bringForward(new Set(['one']));
  run(2, false);
  assert.deepEqual(pose(), whole);
  signal.bringForward(null);
  run(2, false);
  assert.deepEqual(pose(), whole);
});
