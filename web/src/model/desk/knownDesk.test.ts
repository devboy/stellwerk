import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk } from '../../generated/contracts.ts';
import { knownDesk } from './knownDesk.ts';

test('gear this page does not have is left out with its cables, and named', () => {
  const desk = {
    format: 1,
    id: 'linked',
    things: [
      { id: 'a', rack: 'r1', place: { x: 0, z: 0 } },
      { id: 'b', gear: 'maker/new', place: { x: 1, z: 0 } },
      { id: 'c', gear: 'maker/old', place: { x: 2, z: 0 } },
    ],
    cables: [
      { id: '1', from: { thing: 'b', port: 'out' }, to: { thing: 'speakers', port: 'left' } },
      { id: '2', from: { thing: 'c', port: 'out' }, to: { thing: 'speakers', port: 'left' } },
    ],
  } satisfies Desk;
  const known = knownDesk(desk, new Set(['maker/old']));
  assert.deepEqual(known.unknown, ['maker/new']);
  assert.deepEqual([known.desk.things.map(({ id }) => id), known.desk.cables.map(({ id }) => id)], [['a', 'c'], ['2']]);
});
