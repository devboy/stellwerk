import assert from 'node:assert/strict';
import test from 'node:test';
import { adviceOnChange, adviceOnVisit, howSafe, NO_WORK } from './advice.ts';

const safe = { kept: true, nearlyFull: false, forgets: false },
  unsafe = { kept: false, nearlyFull: false, forgets: false },
  forgetful = { kept: false, nearlyFull: false, forgets: true };
const at = new Date(2026, 11, 20, 23, 0).getTime();

test('a browser that deletes is said after the first change, once', () => {
  assert.equal(adviceOnChange({ saves: 1, reminded: false }, forgetful), 'forgets');
  assert.equal(adviceOnChange({ saves: 2, reminded: true }, forgetful), null);
});

test('coming back with changes in no file is said once a visit, and only where the browser deletes', () => {
  const changed = { saves: 5, reminded: true, file: { at, saves: 3 } };
  assert.equal(adviceOnVisit(changed, forgetful, false), 'forgets');
  assert.equal(adviceOnVisit(changed, forgetful, true), null);
  assert.equal(adviceOnVisit({ ...changed, file: { at, saves: 5 } }, forgetful, false), null);
  assert.equal(adviceOnVisit(NO_WORK, forgetful, false), null);
  assert.equal(adviceOnVisit(changed, unsafe, false), null);
});

test('elsewhere nothing is said before there is work, then once that one can save a file', () => {
  assert.equal(adviceOnChange({ saves: 7, reminded: false }, unsafe), null);
  assert.equal(adviceOnChange({ saves: 8, reminded: false }, unsafe), 'remind');
  assert.equal(adviceOnChange({ saves: 8, reminded: false }, safe), null);
  assert.equal(adviceOnChange({ saves: 30, reminded: false }, safe), 'remind');
  assert.equal(adviceOnChange({ saves: 300, reminded: true }, unsafe), null);
});

test('work that a file holds asks for nothing, as right after a file was opened', () => {
  assert.equal(adviceOnChange({ saves: 40, reminded: false, file: { at, saves: 40 } }, forgetful), null);
});

test('space running out is said whatever was said before', () => {
  assert.equal(adviceOnChange({ saves: 1, reminded: true }, { kept: true, nearlyFull: true, forgets: false }), 'full');
});

test('how safe the work is says the age of the file, what changed since and what the browser does', () => {
  assert.match(howSafe(NO_WORK, forgetful, at), /^Never saved to a file · Safari deletes it/);
  const work = { saves: 2, reminded: true, file: { at, saves: 2 } };
  assert.match(howSafe(work, safe, at + 60_000), /^Last file today · this browser keeps it$/);
  assert.match(howSafe(work, unsafe, at + 2 * 3_600_000), /^Last file yesterday · .*not promised/);
  assert.match(howSafe({ ...work, saves: 3 }, safe, at + 5 * 86_400_000), /^Last file 5 days ago, changed since/);
});
