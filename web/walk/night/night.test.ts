import assert from 'node:assert/strict';
import { test } from 'node:test';
import { both, nightPage, type Finding } from './findings.ts';
import { issuesFor } from './issues.ts';

const finding = (what: string, detail = ''): Finding => ({ about: 'Lists', what, detail });

test('only what goes wrong twice is found, whatever was measured', () => {
  assert.deepEqual(both([finding('moves', '3 mm'), finding('blinks')], [finding('moves', '5 mm')]), [
    finding('moves', '3 mm'),
  ]);
});

test('a fault has one issue, and a night full of them one altogether', () => {
  assert.deepEqual(
    issuesFor([finding('moves'), finding('moves'), finding('blinks')], ['Lists: blinks'], 'abc').map(
      ({ title }) => title,
    ),
    ['Lists: moves'],
  );
  const many = Array.from({ length: 11 }, (_, index) => finding(`fault ${index}`));
  assert.equal(issuesFor(many, [], 'abc').length, 1);
  assert.deepEqual(issuesFor(many, ['The nightly walk: most of it went wrong'], 'abc'), []);
});

test('the page of the night says what was good at the second try', () => {
  const page = nightPage([
    { about: 'Lists', seconds: 3.4, found: [], once: [finding('moves')] },
    { about: 'Rings', seconds: 2, found: [finding('gone', 'two\nlines')], once: [] },
  ]);
  assert.match(page, /## 1 found/);
  assert.match(page, /\| Lists \| 3 \| good at the second try; first: moves \|/);
  assert.match(page, / {8}two\n {8}lines/);
});
