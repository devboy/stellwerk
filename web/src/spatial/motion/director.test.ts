import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createDirector, type Layout, type Owner } from './director.ts';
import { copyPose, createPose, frameOf, type Pose } from './pose.ts';

const SIZE = { width: 60, height: 128 };
const poseAt = (x: number, turn = 0): Pose => ({
  position: new THREE.Vector3(x, 0, 0),
  quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), turn),
  scale: 1,
});

function createRack(ids: readonly string[]) {
  const homes = new Map(ids.map((id, index) => [id, poseAt(index * 70, index)])),
    shown = new Map<string, THREE.Matrix4 | 'home'>(ids.map(id => [id, 'home']));
  let calls = 0;
  const director = createDirector({
    home(id, into) {
      const pose = homes.get(id);
      if (pose) copyPose(into, pose);
      return pose ? SIZE : null;
    },
    place(id, frame) {
      calls += 1;
      shown.set(id, frame.clone());
    },
    restore(id) {
      calls += 1;
      shown.set(id, 'home');
    },
  });
  return { director, shown, homes, calls: () => calls };
}
const layoutOf = (...entries: [string, number][]): Layout => ({
  modules: new Map(entries.map(([id, x]) => [id, poseAt(x, 0.4)])),
});
const settle = (step: (seconds: number) => boolean) => {
  let frames = 0;
  while (step(1 / 60)) assert.ok(++frames < 2000, 'never comes to rest');
};

test('modules arrive exactly, go home exactly, and nothing happens at rest', () => {
  const { director, shown, calls } = createRack(['a', 'b']),
    layout = layoutOf(['a', 500]);
  director.show('takeover', layout, true);
  settle(director.step);
  assert.deepEqual(
    (shown.get('a') as THREE.Matrix4).elements,
    frameOf(new THREE.Matrix4(), layout.modules.get('a')!, SIZE).elements,
  );
  assert.equal(shown.get('b'), 'home');
  const before = calls();
  for (let frame = 0; frame < 100; frame += 1) assert.equal(director.step(1 / 60), false);
  assert.equal(calls(), before);
  director.show('takeover', null, true);
  settle(director.step);
  assert.equal(shown.get('a'), 'home');
  assert.equal(director.busy(), false);
});

test('interrupted at random moments by random owners, everything ends at home', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { director, shown } = createRack(['a', 'b', 'c', 'd']),
    owners: Owner[] = ['takeover', 'focus'];
  for (let round = 0; round < 200; round += 1) {
    const owner = owners[Math.floor(random() * owners.length)]!,
      ids = ['a', 'b', 'c', 'd'].filter(() => random() < 0.6);
    director.show(
      owner,
      random() < 0.45 ? null : layoutOf(...ids.map((id): [string, number] => [id, random() * 900])),
      random() < 0.9,
    );
    for (let frames = Math.floor(random() * 40); frames > 0; frames -= 1) director.step(random() / 30);
  }
  for (const owner of owners) director.show(owner, null, true);
  settle(director.step);
  assert.deepEqual([...shown.values()], ['home', 'home', 'home', 'home']);
});

test('a new place is reached from where the module is, without a jump', () => {
  const { director } = createRack(['a']),
    at = createPose(),
    last = new THREE.Vector3();
  director.show('focus', layoutOf(['a', 800]), true);
  for (let frame = 0; frame < 14; frame += 1) director.step(1 / 60);
  for (const change of [
    () => director.show('focus', layoutOf(['a', -300]), true),
    () => director.show('focus', null, true),
    () => director.show('focus', layoutOf(['a', 200]), true),
  ]) {
    last.copy(director.poseOf('a', at)!.position);
    change();
    director.step(1 / 120);
    assert.ok(director.poseOf('a', at)!.position.distanceTo(last) < 40, `jumped ${at.position.distanceTo(last)}`);
    for (let frame = 0; frame < 9; frame += 1) director.step(1 / 60);
  }
});

test('held part of the way, the same progress always gives the same place', () => {
  const { director, shown } = createRack(['a']);
  director.show('takeover', layoutOf(['a', 500]), false);
  const at = (progress: number) => {
    director.hold('takeover', progress);
    director.step(0);
    const frame = shown.get('a')!;
    return frame === 'home' ? frame : [...frame.elements];
  };
  const [quarter, most] = [at(0.25), at(0.8)];
  at(0.5);
  assert.deepEqual(at(0.8), most);
  assert.deepEqual(at(0.25), quarter);
});
