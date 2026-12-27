import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coveredFromRight } from './coveredFromRight.ts';

const covered = { left: 0, right: 434, top: 58, bottom: 0 };

test('a thing gives way only to what reaches it from the right', () => {
  assert.equal(coveredFromRight(covered, 800, 410), true);
  assert.equal(coveredFromRight(covered, 800, 360), false);
  assert.equal(coveredFromRight({ ...covered, right: 0 }, 800, 810), false);
});
