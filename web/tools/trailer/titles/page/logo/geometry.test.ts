import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cornersOf } from './geometry.ts';

test('absolute and relative runs lead from corner to corner', () => {
  assert.deepEqual(cornersOf('M27 7H11.5L8 10.5v2l3.5 3.5h9V20'), [
    [27, 7],
    [11.5, 7],
    [8, 10.5],
    [8, 12.5],
    [11.5, 16],
    [20.5, 16],
    [20.5, 20],
  ]);
});

test('a curve is refused', () => assert.throws(() => cornersOf('M0 0a1 1 0 0 1 2 2'), /straight/));
