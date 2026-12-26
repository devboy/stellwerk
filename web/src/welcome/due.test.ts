import assert from 'node:assert/strict';
import test from 'node:test';
import { welcomeDue, type Visit } from './due.ts';

const first: Visit = { answer: null, publicPage: true, visitedBefore: false, link: false, lookOnly: false };

test('a first visit of the public page is welcomed', () => assert.equal(welcomeDue(first), true));

test('who has been here, came with a link, can only look or runs their own server is left alone', () => {
  for (const other of [{ visitedBefore: true }, { link: true }, { lookOnly: true }, { publicPage: false }])
    assert.equal(welcomeDue({ ...first, ...other }), false, JSON.stringify(other));
});

test('it stays until answered, also over a reload, and comes back on asking', () => {
  assert.equal(welcomeDue({ ...first, answer: 'open', visitedBefore: true }), true);
  assert.equal(welcomeDue({ ...first, answer: 'open', publicPage: false }), true);
  assert.equal(welcomeDue({ ...first, answer: 'done' }), false);
});
