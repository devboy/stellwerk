import assert from 'node:assert/strict';
import test from 'node:test';
import { createGlide } from './glide.ts';

type State = { x: number; added: { min: { x: number } } | null };

test('something that was not there before is there at once, and goes at once, while the rest glides', () => {
  const way = createGlide<State>(),
    alone: State = { x: 0, added: null },
    together: State = { x: 100, added: { min: { x: 300 } } };
  way.to(alone);
  for (const [next, added] of [
    [together, together.added],
    [alone, null],
  ] as const) {
    way.to(next);
    way.step(1 / 60, true);
    assert.ok(way.moving() && way.shown().x > 0 && way.shown().x < 100);
    assert.deepEqual(way.shown().added, added);
    while (way.moving()) way.step(1 / 60, true);
    assert.deepEqual(way.shown(), next);
  }
});
