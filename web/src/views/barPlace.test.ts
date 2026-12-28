import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rowPlace, barPlace } from './barPlace.ts';

test('the bar stands below what covers the top, between what covers the sides', () => {
  assert.deepEqual(barPlace({ left: 0, right: 434, top: 58, bottom: 90 }, 12), { top: 70, left: 12, right: 446 });
  assert.deepEqual(barPlace({ left: 300, right: 0, top: 0, bottom: 0 }, 12), { top: 12, left: 312, right: 12 });
});

test('a line goes between the bars at the top, level with them, only where it fits', () => {
  const before = { left: 20, right: 420, top: 18, height: 48 },
    after = { left: 1180, right: 1420, top: 18, height: 48 };
  assert.deepEqual(rowPlace(before, after, { width: 360, height: 40 }, 1440, 12), { top: 22, left: 432, right: 272 });
  assert.equal(rowPlace(before, after, { width: 760, height: 40 }, 1440, 12), null);
});
