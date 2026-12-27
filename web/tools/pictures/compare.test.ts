import assert from 'node:assert/strict';
import { test } from 'node:test';
import { differing, type Pixels } from './compare.ts';

/** A dark picture, four by four, with these places lit. */
const picture = (...lit: number[]): Pixels => {
  const data = new Uint8Array(4 * 4 * 3);
  for (const at of lit) data.fill(255, at * 3, at * 3 + 3);
  return { data, width: 4, height: 4 };
};

test('an edge a pixel elsewhere is no difference, something new or gone is', () => {
  assert.equal(differing(picture(5), picture(6)).share, 0);
  assert.equal(differing(picture(), picture(5, 6)).share, 2 / 16);
  assert.equal(differing(picture(5, 9), picture()).share, 2 / 16);
  assert.equal(differing(picture(), picture(5)).share, 0, 'a speck');
  assert.equal(differing(picture(), { ...picture(), width: 2 }).share, 1);
});
