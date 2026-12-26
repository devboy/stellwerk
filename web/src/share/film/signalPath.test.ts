import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { longestPath, stationsOf } from './signalPath.ts';

const patch = (...cables: [string, string, string][]) =>
  ({
    patch: {
      connections: cables.map(([id, from, to]) => ({
        id,
        from: { instanceId: from, portId: 'out' },
        to: { instanceId: to, portId: 'in' },
      })),
    },
  }) as unknown as Project;
const ids = (project: Project, among: string[] | null = null) =>
  longestPath(project, among && new Set(among)).map(({ id }) => id);

test('a film follows the longest way and comes to an end in a feedback loop', () => {
  assert.deepEqual(
    ids(
      patch(
        ['1', 'sequencer', 'voice'],
        ['2', 'voice', 'filter'],
        ['3', 'filter', 'output'],
        ['4', 'clock', 'voice'],
        ['5', 'filter', 'voice'],
      ),
    ),
    ['1', '2', '3'],
  );
  assert.deepEqual(ids(patch(['1', 'a', 'b'], ['2', 'b', 'a'])), ['1']);
  assert.deepEqual(ids(patch()), []);
});

test('only cables of the chosen group are followed', () => {
  assert.deepEqual(ids(patch(['1', 'a', 'b'], ['2', 'b', 'c'], ['3', 'c', 'd']), ['2', '3']), ['2', '3']);
});

test('a long way is cut to the part that stays in the rack', () => {
  const way = longestPath(patch(['1', 'pedal', 'a'], ['2', 'a', 'b'], ['3', 'b', 'c'], ['4', 'c', 'speaker']), null);
  assert.deepEqual(
    stationsOf(way, 2, id => id.length === 1).map(({ id }) => id),
    ['2', '3'],
  );
  assert.equal(stationsOf(way, 9, () => true).length, 4);
});
