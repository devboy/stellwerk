import assert from 'node:assert/strict';
import test from 'node:test';
import { boundsOnScreen, frame, panBy, zoomAt, type Stage } from './camera.ts';

const view = { width: 1600, height: 1000 };
const face = { x: 300, y: 130, width: 10, height: 128.5 };
const home = frame({ x: 200, y: 100, width: 320, height: 190 }, view, { left: 0, right: 0, top: 0, bottom: 0 });
const stage: Stage = { content: { x: 0, y: 0, width: 850, height: 400 }, view, focus: { camera: home, face } };

test('in focus the flat camera zooms from a little back to close up and never loses the module', () => {
  let camera = home,
    nearest = home.scale,
    farthest = home.scale;
  for (let index = 0; index < 3000; index += 1) {
    const way = (wave: number) => Math.sin(index / wave);
    camera =
      Math.floor(index / 41) % 2
        ? panBy(camera, way(90) * 200, way(70) * 200, stage)
        : zoomAt(camera, { x: 800 + way(13) * 700, y: 500 + way(17) * 400 }, Math.exp(way(160) / 4), stage);
    const seen = boundsOnScreen(camera, face);
    assert.ok(seen.x < view.width && seen.x + seen.width > 0, `step ${index}: the module is out of sight`);
    assert.ok(seen.y < view.height && seen.y + seen.height > 0, `step ${index}: the module is out of sight`);
    nearest = Math.max(nearest, camera.scale);
    farthest = Math.min(farthest, camera.scale);
  }
  assert.ok(nearest > home.scale * 2.8, `only ${nearest / home.scale} times nearer`);
  assert.ok(farthest >= home.scale / 1.2 - 1e-6);
});
