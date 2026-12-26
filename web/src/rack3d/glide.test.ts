import assert from 'node:assert/strict';
import test from 'node:test';
import { createGlide } from './glide.ts';

test('what takes the place of nothing is there at once, while the rest glides', () => {
  const way = createGlide<{ width: number; added: { x: number } | null }>();
  way.to({ width: 100, added: null });
  way.to({ width: 200, added: { x: 5 } });
  way.step(0.016, true);
  assert.deepEqual(way.shown().added, { x: 5 });
  assert.ok(way.shown().width > 100 && way.shown().width < 200);
});
