import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomFor } from './stillRoom.ts';

test('a line holds the same room whichever of its wordings it says, so nothing under it moves', () => {
  const every = ['Home is open.', 'Looking at Night Shift.', 'Looking at a rack with a very long name.'];
  const held = (now: string) => [...roomFor(now, every)].sort();
  for (const now of every) assert.deepEqual(held(now), [...every].sort());
  assert.deepEqual(roomFor('Only this.', []), ['Only this.']);
});
