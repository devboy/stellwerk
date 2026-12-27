import assert from 'node:assert/strict';
import test from 'node:test';
import { deskUnder } from './deskSize.ts';
import { fits } from './fit.ts';
import { nextPlace } from './nextPlace.ts';
import { cornersOf, outlineAt, rectAround } from './outline.ts';
import { plusPlace } from './plusPlace.ts';

const rect = (width: number, depth: number, x = 0) => ({
  minX: x - width / 2,
  maxX: x + width / 2,
  minZ: -depth / 2,
  maxZ: depth / 2,
});
const stands = (width: number, depth: number, x = 0) => ({ outline: cornersOf(rect(width, depth, x)), tall: false });

test('what arrives lands where the + marks, beside all that is there, and the desk grows to hold it', () => {
  const standing = [stands(500, 300), stands(400, 250, 600), stands(300, 200, -600)],
    outlines = standing.map(({ outline }) => outline),
    before = deskUnder(outlines),
    plus = plusPlace(outlines, before)!;
  for (const size of [
    { width: 300, depth: 180 },
    { width: 900, depth: 450 },
  ]) {
    const place = nextPlace(size, false, standing)!,
      own = outlineAt(size, place),
      { minX, maxZ } = rectAround(own);
    // The + and the newcomer begin at the same edge, to within the grid.
    assert.ok(Math.abs(minX - (plus.x - 55)) < 25);
    assert.ok(Math.abs(maxZ - 150) < 25, 'level with the front of the first thing');
    assert.ok(outlines.every(other => fits(own, other)));
    assert.ok(deskUnder([...outlines, own]).maxX > before.maxX);
  }
});

test('where beside them there is no room it lands in front or behind, and nowhere on a full desk', () => {
  const wide = [stands(500, 300), stands(1500, 300, 1100)],
    size = { width: 900, depth: 300 },
    own = outlineAt(size, nextPlace(size, false, wide)!);
  assert.ok(rectAround(own).minX < 1850, 'not beyond the right end');
  assert.ok(wide.every(({ outline }) => fits(own, outline)));
  assert.equal(nextPlace({ width: 3000, depth: 1500 }, false, [stands(3000, 1500)]), null);
});
