import assert from 'node:assert/strict';
import test from 'node:test';
import { fits } from './fit.ts';
import { cornersOf, type Rect } from './outline.ts';
import { plusPlace } from './plusPlace.ts';

const rect = (width: number, depth: number, x = 0, z = 0): Rect => ({
  minX: x - width / 2,
  maxX: x + width / 2,
  minZ: z - depth / 2,
  maxZ: z + depth / 2,
});
const desk = rect(2000, 900, 0, 100);

test('the + stands right of a lone case of any size, on the desk and clear of it', () => {
  for (const [width, depth] of [
    [260, 130],
    [494, 433],
    [951, 480],
  ] as const) {
    const own = cornersOf(rect(width, depth)),
      at = plusPlace([own], desk)!;
    assert.ok(at.x > width / 2 && at.x < desk.maxX && at.z < desk.maxZ);
    assert.ok(fits(cornersOf(rect(100, 100, at.x, at.z)), own, 30));
  }
});

test('it goes to the left where the right is taken, and away where nothing is free', () => {
  const own = cornersOf(rect(600, 400)),
    right = cornersOf(rect(700, 400, 660));
  assert.ok(plusPlace([own, right], desk)!.x < -300);
  assert.equal(plusPlace([cornersOf(rect(2000, 900, 0, 100))], desk), null);
});
