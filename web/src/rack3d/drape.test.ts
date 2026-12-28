import assert from 'node:assert/strict';
import test from 'node:test';
import { drape } from './drape.ts';

/** A cable lying on a box: up one side, flat over it, down the other, with a corner at each edge. */
const over = (from: number) =>
  Array.from({ length: 44 }, (_, index) => {
    const x = index * 30;
    return { x, y: Math.max(0, Math.min(40, x - from, from + 700 - x)), z: 0 };
  });
/** The sharpest change of slope between neighbouring stretches. */
const sharpest = (points: readonly { x: number; y: number }[]) =>
  Math.max(
    ...points.slice(2).map((point, index) => {
      const [a, b] = [points[index]!, points[index + 1]!];
      return Math.abs(Math.atan2(point.y - b.y, point.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
    }),
  );

test('a long cable is rounded over corners, never lower than it lies, and moves as evenly as it does', () => {
  const rope = over(300),
    drawn = drape(rope, 1400);
  assert.ok(sharpest(drawn) < sharpest(rope) * 0.65, `${sharpest(drawn)} of ${sharpest(rope)}`);
  for (const [index, point] of drawn.entries()) assert.ok(point.y >= rope[index]!.y - 1e-9);
  assert.deepEqual([drawn[0], drawn.at(-1)], [rope[0], rope.at(-1)]);
  const next = drape(over(305), 1400);
  assert.ok(next.every((point, index) => Math.abs(point.y - drawn[index]!.y) <= 6));
  // A short one is drawn as it is.
  assert.deepEqual(drape(rope, 200), rope);
});
