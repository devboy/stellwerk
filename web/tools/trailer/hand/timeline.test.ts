import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Place } from '../shot.ts';
import { planHand } from './timeline.ts';

/** A jack that drifts to the right while the camera moves. */
const aim = (place: Place, frame: number) =>
  'x' in place ? { x: place.x * 1280, y: place.y * 720 } : { x: 300 + frame, y: 300 };
const hand = planHand(
  [
    { does: 'jump', at: 10, to: { x: 0.8, y: 0.8 } },
    { does: 'reach', arrive: 50, to: { jack: 'a.out' } },
    { does: 'key', at: 56, key: 'c', means: 'take' },
    { does: 'reach', arrive: 92, to: { jack: 'b.in' } },
    { does: 'click', at: 102, means: 'plug', lands: { at: 112, on: { jack: 'b.in' } } },
    { does: 'leave', at: 140 },
  ],
  { aim, bounds: { width: 1280, height: 720 }, seed: 'test' },
);

test('the button comes down and up on the jack as it lies when it is used', () => {
  assert.deepEqual(
    hand.presses.map(({ frame, does }) => [frame, does]),
    [
      [56, 'key'],
      [97, 'down'],
      [102, 'up'],
    ],
  );
  assert.deepEqual(hand.at(56), { x: 356, y: 300 });
  assert.deepEqual(hand.at(102), { x: 402, y: 300 });
});

test('there is a pointer only while something is being done', () => {
  assert.equal(hand.at(9), null);
  assert.equal(hand.at(140), null);
  assert.ok(hand.at(10));
});

test('what is carried arrives later than the button comes up', () => {
  assert.deepEqual(
    hand.moments.filter(({ kind }) => kind === 'plug'),
    [{ frame: 112, kind: 'plug', at: { x: 412, y: 300 } }],
  );
});

test('refuses a click before the pointer is there', () => {
  assert.throws(() =>
    planHand(
      [
        { does: 'jump', at: 0, to: { x: 0, y: 0 } },
        { does: 'reach', arrive: 50, to: { x: 0.5, y: 0.5 } },
        { does: 'click', at: 52 },
      ],
      { aim, bounds: { width: 1280, height: 720 }, seed: 'test' },
    ),
  );
});
