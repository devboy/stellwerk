import assert from 'node:assert/strict';
import test from 'node:test';
import {
  between,
  frame,
  keepInView,
  movedInto,
  panBy,
  scaleRange,
  toScreen,
  toWorld,
  zoomAt,
  type Camera,
  type Stage,
  inSight,
} from './camera.ts';

const stage: Stage = { content: { x: -8, y: 0, width: 850, height: 760 }, view: { width: 1500, height: 912 } };
const insets = { left: 92, right: 20, top: 40, bottom: 76 };
const fit = frame(stage.content, stage.view, insets);
const corners = [
  [2, 2],
  [1498, 2],
  [2, 910],
  [1498, 910],
  [750, 456],
].map(([x, y]) => ({ x, y }));

test('the point under the pointer stays put while the rack may go where that takes it', () => {
  let camera = zoomAt(fit, corners[4]!, 3, stage);
  const at = { x: 700, y: 430 },
    point = toWorld(camera, at);
  for (const factor of [...Array(15).fill(1.12), ...Array(15).fill(1 / 1.12)]) {
    camera = zoomAt(camera, at, factor, stage);
    const now = toScreen(camera, point);
    assert.ok(Math.hypot(now.x - at.x, now.y - at.y) < 1e-6);
  }
});

/** Where the content starts and ends on screen. */
const edges = (camera: Camera, { content } = stage) => {
  const a = toScreen(camera, content),
    b = toScreen(camera, { x: content.x + content.width, y: content.y + content.height });
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
};
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 0.5, `${actual} is not ${expected}`);
const scrolled = (camera: Camera, dx: number, dy: number, on = stage) => {
  let now = camera;
  for (let step = 0; step < 300; step++) now = panBy(now, dx, dy, on);
  return now;
};
/** As the studio covers the canvas: the line at the bottom. */
const covered: Stage = { ...stage, covered: { left: 0, right: 0, top: 0, bottom: 52 } };

test('a rack smaller than the window cannot leave it in any direction', () => {
  const small = zoomAt(fit, corners[4]!, 0.6, covered),
    { width, height } = stage.view;
  near(edges(scrolled(small, -40, 0, covered)).left, 0);
  near(edges(scrolled(small, 40, 0, covered)).right, width);
  near(edges(scrolled(small, 0, -40, covered)).top, 0);
  near(edges(scrolled(small, 0, 40, covered)).bottom, height - 52);
});

test('the edge of a larger rack comes in by 12 percent of the window at most, in all four directions', () => {
  const large = zoomAt(fit, corners[4]!, 6, covered),
    { width, height } = stage.view;
  near(edges(scrolled(large, 40, 0, covered)).left, width * 0.12);
  near(edges(scrolled(large, -40, 0, covered)).right, width * 0.88);
  near(edges(scrolled(large, 0, 40, covered)).top, height * 0.12);
  // Also above what lies over the bottom, so that the lowest jacks can be worked at.
  near(edges(scrolled(large, 0, -40, covered)).bottom, height * 0.88);
});

test('under a wide sheet the edge of the rack still comes out, and no farther', () => {
  const sheet: Stage = { ...stage, covered: { left: 0, right: 420, top: 0, bottom: 52 } };
  near(edges(scrolled(zoomAt(fit, corners[4]!, 6, sheet), -40, 0, sheet)).right, stage.view.width - 420);
});

test('a scroll slows down before its end, however it is divided into steps', () => {
  const large = zoomAt(fit, corners[4]!, 6, stage),
    room = stage.view.width * 0.12 - edges(large).left;
  const almost = panBy(large, room - 10, 0, stage),
    moved = edges(panBy(almost, 30, 0, stage)).left - edges(almost).left;
  assert.ok(moved > 0 && moved < 15, `${moved}`);
  const once = panBy(large, room + 100, 0, stage),
    twice = panBy(panBy(large, room - 20, 0, stage), 120, 0, stage);
  near(once.x, twice.x);
});

test('zooming at a corner keeps the rack in the picture', () => {
  for (const at of corners) {
    let camera = fit;
    for (const factor of [...Array(20).fill(1.2), ...Array(40).fill(1 / 1.2), ...Array(10).fill(1.2)]) {
      camera = zoomAt(camera, at, factor, covered);
      const kept = keepInView(camera, covered);
      near(kept.x, camera.x);
      near(kept.y, camera.y);
    }
  }
});

test('what a jump has put out of bounds is not pulled back at once, and goes no farther out', () => {
  const large = zoomAt(fit, corners[4]!, 6, stage);
  const out = { ...large, x: large.x + stage.view.width * 0.3 - edges(large).left };
  near(panBy(out, 50, 0, stage).x, out.x);
  near(panBy(out, -50, 0, stage).x, out.x - 50);
  near(edges(zoomAt(out, { x: edges(out).left, y: 400 }, 1.1, stage)).left, edges(out).left);
});

test('zoom runs from the whole rack to one jack', () => {
  const { min, max } = scaleRange(stage);
  assert.ok(stage.content.width * min < stage.view.width && stage.content.height * min < stage.view.height);
  assert.ok(8 * max > stage.view.height * 0.85);
  assert.equal(zoomAt(fit, corners[4], 1e6, stage).scale, max);
  assert.equal(zoomAt(fit, corners[4], 1e-6, stage).scale, min);
});

test('a frame centres its bounds in the uncovered part of the canvas', () => {
  const covered = frame(stage.content, stage.view, { ...insets, right: 340 });
  const left = toScreen(covered, stage.content).x,
    right = left + stage.content.width * covered.scale;
  assert.ok(left >= 92 - 1e-9 && right <= 1500 - 340 + 1e-9);
  assert.ok(Math.abs(left - 92 - (1160 - right)) < 1e-9);
});

test('a flight starts and ends exactly at its cameras and never swings past them', () => {
  const close = frame({ x: 300, y: 320, width: 60, height: 128 }, stage.view, insets);
  const start = between(fit, close, 0);
  assert.ok(Math.hypot(start.x - fit.x, start.y - fit.y) < 1e-6);
  assert.deepEqual(between(fit, close, 1), close);
  for (let t = 0.1; t < 1; t += 0.1)
    assert.ok(between(fit, close, t).scale > fit.scale && between(fit, close, t).scale < close.scale);
  assert.deepEqual(keepInView(close, stage), close);
});

test('a panel moves a view out of its way, shrinking only a rack that would not fit, and closing undoes it', () => {
  const open = { left: 0, right: 0, top: 0, bottom: 0 },
    sheet = { ...open, right: 500 };
  for (const scale of [0.6, 1.1]) {
    const camera = { x: 750 - 417 * scale, y: 40, scale },
      moved = movedInto(camera, stage, open, sheet),
      left = moved.x + stage.content.x * moved.scale;
    assert.ok(left >= -0.5 && left + stage.content.width * moved.scale <= 1000.5);
    assert.equal(moved.scale, Math.min(scale, 1000 / stage.content.width));
    const back = movedInto(moved, stage, sheet, open);
    assert.ok(back.x + stage.content.x * back.scale >= 0);
  }
  const close = { x: -900, y: -700, scale: 4 };
  assert.deepEqual(movedInto(close, stage, open, sheet), { x: -1150, y: -700, scale: 4 });
});

test('speakers cut by what lies over the top are not in sight, and the fit of everything takes them in', () => {
  const view = { width: 1440, height: 900 },
    covered = { left: 0, right: 0, top: 64, bottom: 52 },
    speakers = { x: -130, y: -240, width: 800, height: 184 },
    content = { x: -130, y: -240, width: 800, height: 840 },
    stage = { view, content, covered };
  assert.ok(!inSight({ x: 300, y: 200, scale: 1 }, speakers, stage));
  assert.ok(inSight(frame(content, view, covered), speakers, stage));
});
