import assert from 'node:assert/strict';
import test from 'node:test';
import { createRope, type Point3, type Rope } from './rope.ts';

const at = (x: number, y: number, z = 0): Point3 => ({ x, y, z });
const out = at(0, 0, 1);
const apart = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const measured = ({ points }: Rope) =>
  points.slice(1).reduce((sum, point, index) => sum + apart(point, points[index]!), 0);
/** Runs until the cable rests and returns how long that took. */
function settle(rope: Rope, frame = 1 / 60, most = 8) {
  let time = 0;
  while (time < most && rope.step(frame)) time += frame;
  return time;
}

test('it hangs below its ends with the length it was paid out', () => {
  const rope = createRope({ start: { at: at(0, 0), direction: out }, end: { at: at(200, 0), direction: out } });
  settle(rope);
  assert.ok(Math.abs(measured(rope) / rope.length() - 1) < 0.06, `${measured(rope)} instead of ${rope.length()}`);
  const lowest = Math.min(...rope.points.map(({ y }) => y));
  assert.ok(lowest < -20 && lowest > -140, `sags by ${-lowest}`);
  assert.deepEqual({ ...rope.points[0] }, at(0, 0));
  assert.deepEqual({ ...rope.points.at(-1) }, at(200, 0));
});

test('it pays out while the hand moves away and never tears', () => {
  const rope = createRope({ start: { at: at(0, 0), direction: out }, end: { at: at(10, 0), direction: out } });
  for (let frame = 1; frame <= 30; frame += 1) {
    rope.holdEnd({ at: at(10 + frame * 30, 0), direction: out });
    rope.step(1 / 60);
    assert.ok(measured(rope) < rope.length() * 1.1 + 25, `frame ${frame}: ${measured(rope)} of ${rope.length()}`);
  }
  settle(rope);
  assert.ok(rope.length() > 910);
});

test('it comes to rest and then stays exactly where it is', () => {
  const rope = createRope({ start: { at: at(0, 0), direction: out }, end: { at: at(120, 40), direction: out } });
  const time = settle(rope);
  assert.ok(time < 4, `took ${time} s`);
  const before = JSON.stringify(rope.points);
  assert.equal(rope.step(1), false);
  assert.equal(JSON.stringify(rope.points), before);
  rope.holdEnd({ at: at(130, 40), direction: out });
  assert.equal(rope.step(1 / 60), true);
});

test('it rests on what is solid instead of passing through', () => {
  const floor = -30,
    pushOut = (point: Point3) => {
      if (point.y < floor) point.y = floor;
    };
  const rope = createRope({ start: { at: at(0, 0), direction: out }, end: { at: at(20, 0), direction: out }, pushOut });
  for (let frame = 0; frame < 240; frame += 1) {
    rope.holdEnd({ at: at(150 + 130 * Math.sin(frame / 6), 20 * Math.cos(frame / 9)), direction: out });
    rope.step(1 / 60);
    assert.ok(
      rope.points.every(({ y }) => y >= floor - 1e-9),
      `frame ${frame}`,
    );
  }
  const time = settle(rope);
  assert.ok(time < 6, `took ${time} s`);
  assert.ok(rope.points.filter(({ y }) => y < floor + 0.5).length > 3, 'it lies on the floor');
});

test('it moves the same at 60 and at 120 frames per second', () => {
  const run = (rate: number) => {
    const rope = createRope({ start: { at: at(0, 0), direction: out }, end: { at: at(20, 0), direction: out } });
    for (let frame = 1; frame <= rate / 2; frame += 1) {
      // Corners of the path fall on frames of both rates.
      const time = frame / rate,
        there = Math.min(time, 0.25) * 4;
      rope.holdEnd({ at: at(20 + 260 * there, 60 * there), direction: out });
      rope.step(1 / rate);
    }
    return rope.points.map(point => ({ ...point }));
  };
  const slow = run(60),
    fast = run(120);
  const furthest = Math.max(...slow.map((point, index) => apart(point, fast[index]!)));
  assert.ok(furthest < 1e-6, `${furthest} mm apart`);
});

test('a long pause does not throw it about, and a cable that was let go falls', () => {
  const rope = createRope({ start: { at: at(0, 0), direction: out }, end: { at: at(150, 0), direction: out } });
  rope.step(1000);
  assert.ok(rope.points.every(({ x, y, z }) => Math.hypot(x, y, z) < 400));
  rope.letGo();
  for (let frame = 0; frame < 18; frame += 1) rope.step(1 / 60);
  assert.ok(rope.points.every(({ y }) => y < -40));
});

test('a cable held by one end hangs straight down from it and keeps its length', () => {
  const rope = createRope({ start: null, end: { at: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: -1, z: 0 } } }),
    before = rope.length();
  rope.holdEnd({ at: { x: 300, y: 100, z: 0 }, direction: { x: 0, y: -1, z: 0 } });
  for (let step = 0; step < 600; step += 1) rope.step(1 / 60);
  const free = rope.points[0]!,
    held = rope.points.at(-1)!;
  assert.equal(rope.length(), before);
  assert.ok(Math.abs(free.x - held.x) < 12, `${free.x} below ${held.x}`);
  assert.ok(held.y - free.y > before * 0.7);
});

/** The radius of the bend at each point, judged over a few millimetres on either side. */
function tightest({ points }: Rope) {
  const along = [0];
  for (let index = 1; index < points.length; index += 1)
    along.push(along[index - 1]! + apart(points[index]!, points[index - 1]!));
  let radius = Infinity;
  for (let index = 1; index < points.length - 1; index += 1) {
    let before = index,
      after = index;
    while (before > 0 && along[index]! - along[before]! < 4) before -= 1;
    while (after < points.length - 1 && along[after]! - along[index]! < 4) after += 1;
    const [a, b, c] = [points[before]!, points[index]!, points[after]!],
      sides = [apart(a, b), apart(b, c), apart(c, a)],
      half = (sides[0]! + sides[1]! + sides[2]!) / 2,
      area = Math.sqrt(Math.max(0, half * (half - sides[0]!) * (half - sides[1]!) * (half - sides[2]!)));
    if (area > 1e-9) radius = Math.min(radius, (sides[0]! * sides[1]! * sides[2]!) / (4 * area));
  }
  return radius;
}

test('a cable with a bend radius has no kinks, however close the jacks are, also over knobs', () => {
  const knob = { x: 18, y: -6 },
    pushOut = (point: Point3) => {
      const x = point.x - knob.x,
        y = point.y - knob.y,
        away = Math.hypot(x, y) || 1;
      if (point.z >= 18 || away >= 12) return;
      point.x = knob.x + (x / away) * 12;
      point.y = knob.y + (y / away) * 12;
    };
  for (const span of [0, 12, 35, 90, 220]) {
    const rope = createRope({
      start: { at: at(0, 0, 14), direction: out },
      end: { at: at(span, 0, 24), direction: out },
      bendRadius: 16,
      pushOut,
    });
    for (let frame = 0; frame < 240; frame += 1) {
      rope.holdEnd({ at: at(span * (1 + 0.3 * Math.sin(frame / 30)), 12 * Math.sin(frame / 23), 24), direction: out });
      rope.step(1 / 60);
      assert.ok(tightest(rope) > 4.5, `span ${span}, frame ${frame}: bends on ${tightest(rope).toFixed(1)} mm`);
    }
  }
});
