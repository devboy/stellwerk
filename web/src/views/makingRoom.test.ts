import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoomMaker } from './makingRoom.ts';

test('a view nobody moved since goes back exactly, a moved one only by the change', () => {
  const room = createRoomMaker<number, { width: number }>(
      (view, from, to) => view * (to.width / from.width),
      (a, b) => a === b,
    ),
    all = { width: 1 },
    part = { width: 0.7 },
    less = { width: 0.5 };
  const made = room(3, all, part);
  assert.equal(room(room(made, part, less), less, all), 3);
  assert.equal(room(room(3, all, part) + 0.7, part, all), (3 * 0.7 + 0.7) / 0.7);
});
