import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFramed } from './frame.ts';

test('a page is framed when the topmost window is not its own', () => {
  const own = {};
  assert.equal(isFramed({ top: own, self: own }), false);
  assert.equal(isFramed({ top: {}, self: own }), true);
});
