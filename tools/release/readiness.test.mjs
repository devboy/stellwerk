import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hindrances } from './readiness.mjs';

const run = (name, conclusion) => ({ name, conclusion });
const said = context => ({ context, state: 'SUCCESS' });
const open = (...statusCheckRollup) => ({ state: 'OPEN', isDraft: false, baseRefName: 'main', statusCheckRollup });
const green = [run('checks', 'SUCCESS'), said('review')];

test('a checked pull request goes in once somebody has looked at it', () => {
  assert.deepEqual(hindrances(open(...green), []), []);
  assert.match(hindrances(open(green[0]), [])[0], /looked at it/);
  assert.match(hindrances(open(run('checks', 'FAILURE'), green[1]), [])[0], /red/);
  assert.match(hindrances(open(green[1]), [])[0], /not done/);
});

test('pictures hold nothing up', () => {
  assert.deepEqual(hindrances(open(...green, run('pictures', 'FAILURE')), []), []);
});

test('one built on another goes in only after it', () => {
  const second = { ...open(...green), baseRefName: 'first' };
  assert.match(hindrances(second, [])[0], /not in yet/);
  assert.deepEqual(hindrances(second, ['first']), []);
});
