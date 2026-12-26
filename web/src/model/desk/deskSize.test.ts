import assert from 'node:assert/strict';
import test from 'node:test';
import { deskFor, deskUnder } from './deskSize.ts';

test('a set size keeps the first thing in the middle with the room behind it that a grown desk gives', () => {
  const first = { minX: 100, maxX: 700, minZ: -200, maxZ: 200 },
    grown = deskFor(first, [], 400);
  assert.deepEqual(deskUnder(first, [], null), grown);
  assert.deepEqual(deskUnder(first, [], { widthMm: 2400, depthMm: 1000 }), {
    minX: -800,
    maxX: 1600,
    minZ: grown.minZ,
    maxZ: grown.minZ + 1000,
  });
});
