import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barPlace } from './barPlace.ts';

test('the bar stands below what covers the top, between what covers the sides', () => {
  assert.deepEqual(barPlace({ left: 0, right: 434, top: 58, bottom: 90 }, 12), { top: 70, left: 12, right: 446 });
  assert.deepEqual(barPlace({ left: 300, right: 0, top: 0, bottom: 0 }, 12), { top: 12, left: 312, right: 12 });
});
