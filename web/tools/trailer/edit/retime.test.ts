import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameShowing, timeAt, type Keys } from './retime.ts';

test('time runs straight between the keys and holds outside them', () => {
  const keys = [
    [10, 4],
    [50, 14],
  ] as const;
  assert.deepEqual(
    [0, 10, 30, 50, 90].map(frame => timeAt(keys, frame)),
    [4, 4, 9, 14, 14],
  );
});

test('what a slowed piece shows lands where its time is reached, once', () => {
  const slowed = [
    [0, 20],
    [40, 30],
  ] as const;
  assert.equal(frameShowing(slowed, 28, 41), 32);
});

/** Plays on from this frame of the take at its own speed. */
const from = (start: number): Keys => [
  [0, start],
  [1e6, start + 1e6],
];

test('what happened before the cut, or never comes, is not in the piece', () => {
  assert.equal(frameShowing(from(30), 28, 56), null);
  assert.equal(frameShowing(from(0), 28, 20), null);
  assert.equal(frameShowing(from(14), 28, 56), 14);
});
