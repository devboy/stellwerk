import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { attentionValues, createAttention, type LitPlace, type LitScene } from './attention.ts';

const camera = new THREE.PerspectiveCamera();
const place = (key: string, light: number): LitPlace => ({
  key,
  light,
  module: key !== 'rack',
  object: new THREE.Object3D(),
  center: new THREE.Vector3(),
  half: new THREE.Vector3(1, 1, 1),
});
const now = () => {
  const { attentionRoom, attentionBoxes } = attentionValues,
    [room, count, on] = attentionRoom[0]!.toArray();
  return { room, on, lights: attentionBoxes.slice(0, count).map(({ w }) => w) };
};
const settle = (attention: ReturnType<typeof createAttention>, scene: LitScene) => {
  attention.show(scene);
  let frames = 0;
  while (attention.step(1 / 60, true)) assert.ok(++frames < 300, 'the light never comes to rest');
  attention.follow(camera);
};

test('light settles exactly, and the untouched studio is drawn without it again', () => {
  const attention = createAttention(),
    rack = place('rack', 1);
  settle(attention, { room: 0.3, places: [{ ...rack, light: 0.5 }, place('a', 1)] });
  assert.deepEqual(now(), { room: 0.3, on: 1, lights: [0.5, 1] });
  settle(attention, { room: 1, places: [rack] });
  assert.deepEqual(now(), { room: 1, on: 0, lights: [1] });
});

test('a module that loses the light fades into the rack around it and is then let go', () => {
  const attention = createAttention(),
    rack = place('rack', 0.5);
  settle(attention, { room: 0.3, places: [rack, place('a', 1)] });
  attention.show({ room: 0.3, places: [rack, place('b', 1)] });
  attention.step(1 / 60, true);
  attention.follow(camera);
  const {
    lights: [around, leaving, coming],
  } = now();
  assert.ok(around === 0.5 && leaving! > 0.5 && leaving! < 1 && coming! > 0.5 && coming! < 1);
  while (attention.step(1 / 60, true));
  attention.follow(camera);
  assert.deepEqual(now().lights, [0.5, 1]);
});

test('with animations off the light is there at once, and the same scene again is no change', () => {
  const attention = createAttention(),
    scene = { room: 0.3, places: [place('rack', 0.5)] };
  assert.equal(attention.show(scene), true);
  assert.equal(attention.step(1 / 60, false), false);
  attention.follow(camera);
  assert.deepEqual(now(), { room: 0.3, on: 1, lights: [0.5] });
  assert.equal(attention.show(scene), false);
});
