import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placed } from './model.ts';

test('shots lie end to end', () => {
  const shots = [
    { id: 'a', beats: 4 },
    { id: 'b', beats: 2 },
    { id: 'c', beats: 1 },
  ];
  assert.deepEqual(
    placed(shots).map(({ from, frames }) => [from, frames]),
    [
      [0, 112],
      [112, 56],
      [168, 28],
    ],
  );
});
