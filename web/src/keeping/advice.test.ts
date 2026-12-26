import assert from 'node:assert/strict';
import test from 'node:test';
import { advice, NO_WORK } from './advice.ts';

const safe = { kept: true, nearlyFull: false },
  unsafe = { kept: false, nearlyFull: false };

test('nothing is said before there is work, then once that one can save a file', () => {
  assert.equal(advice(NO_WORK, safe), null);
  assert.equal(advice({ saves: 8, reminded: false }, safe), null);
  assert.equal(advice({ saves: 8, reminded: false }, unsafe), 'remind');
  assert.equal(advice({ saves: 30, reminded: false }, safe), 'remind');
  assert.equal(advice({ saves: 300, reminded: true }, unsafe), null);
});

test('space running out is said whatever was said before', () => {
  assert.equal(advice({ saves: 1, reminded: true }, { kept: true, nearlyFull: true }), 'full');
});
