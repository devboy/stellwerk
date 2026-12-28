import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cropsOf, excerptOf } from './excerpt.ts';
import type { SceneFile } from '../capture/scene.ts';

const PICTURE = { width: 1920, height: 1080 };
const scene: SceneFile = {
  fps: 60,
  ...PICTURE,
  frames: 100,
  events: [
    { frame: 10, kind: 'plug', at: { x: 960, y: 540 } },
    { frame: 40, kind: 'plug', at: { x: 1200, y: 600 } },
    { frame: 90, kind: 'place', at: { x: 0, y: 0 } },
  ],
  tracks: {
    pointer: Array.from({ length: 100 }, (_, frame) => [frame, 0] as const),
  },
};

test('an excerpt keeps only what happens in it, on its own frames', () => {
  const cut = excerptOf(scene, 50, { from: 30 });
  assert.deepEqual(
    cut.events.map(({ frame }) => frame),
    [10],
  );
  assert.deepEqual(cut.tracks.pointer[0], [30, 0]);
  assert.equal(cut.tracks.pointer.length, 50);
});

test('what happens in a punched stretch stays on the thing it happens to', () => {
  const cut = excerptOf(scene, 50, { from: 10, punches: [{ from: 20, scale: 2, x: 1200, y: 600 }] });
  const [before, after] = cut.events;
  assert.deepEqual(before!.at, { x: 960, y: 540 });
  assert.deepEqual(after!.at, { x: 960, y: 540 });
});

test('a punch near an edge is held inside the picture', () => {
  const [, crop] = cropsOf(50, [{ from: 10, scale: 2, x: 1900, y: 20 }], PICTURE);
  assert.deepEqual([crop!.x, crop!.y, crop!.width, crop!.height], [960, 0, 960, 540]);
});

test('an excerpt past the end of its take is refused', () => {
  assert.throws(() => excerptOf(scene, 50, { from: 60 }), /not the 60 to 110/);
});
