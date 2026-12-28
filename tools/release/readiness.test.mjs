import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hindrances } from './readiness.mjs';

const run = (name, conclusion, more = {}) => ({
  name,
  conclusion,
  status: conclusion ? 'COMPLETED' : 'QUEUED',
  ...more,
});
const said = context => ({ context, state: 'SUCCESS' });
const open = (...statusCheckRollup) => ({ state: 'OPEN', isDraft: false, baseRefName: 'main', statusCheckRollup });
const green = [run('checks', 'SUCCESS'), run('pictures', 'SUCCESS'), said('review')];

test('a checked pull request goes in once somebody has looked at it', () => {
  assert.deepEqual(hindrances(open(...green), []), []);
  assert.match(hindrances(open(green[0], green[1]), [])[0], /looked at it/);
  assert.match(hindrances(open(run('checks', 'FAILURE'), green[1], green[2]), [])[0], /red/);
  assert.match(hindrances(open(green[1], green[2]), [])[0], /not done/);
});

test('pictures that differ, or that no Mac takes, need a person', () => {
  const differs = [green[0], run('pictures', 'FAILURE'), green[2]];
  assert.match(hindrances(open(...differs), [])[0], /differ/);
  assert.deepEqual(hindrances(open(...differs, said('pictures seen')), []), []);
  const waits = open(green[0], run('pictures', '', { startedAt: '2026-01-01T00:00:00Z' }), green[2]);
  assert.match(hindrances(waits, [], Date.parse('2026-01-01T00:05:00Z'))[0], /being taken/);
  assert.match(hindrances(waits, [], Date.parse('2026-01-01T00:11:00Z'))[0], /no Mac/);
  // GitHub gives a job up that no Mac has taken for a quarter of an hour.
  assert.match(hindrances(open(green[0], run('pictures', 'CANCELLED'), green[2]), [])[0], /no Mac/);
  const skipped = [green[0], run('pictures', 'SKIPPED'), green[2]];
  assert.deepEqual(hindrances(open(...skipped, run('drawn', 'SUCCESS')), []), []);
  assert.equal(hindrances(open(...skipped, run('drawn', 'FAILURE')), []).length, 1);
});

test('one built on another goes in only after it', () => {
  const second = { ...open(...green), baseRefName: 'first' };
  assert.match(hindrances(second, [])[0], /not in yet/);
  assert.deepEqual(hindrances(second, ['first']), []);
});
