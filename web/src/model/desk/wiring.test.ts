import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { deskPatch, type WiredDesk } from './wiring.ts';

const rack = (cable: string): Project =>
  ({
    definitions: [],
    instances: [{ id: 'vco', definitionId: 'd', status: 'owned', values: {} }],
    patch: {
      connections: [{ id: cable, from: { instanceId: 'vco', portId: 'out' }, to: { instanceId: 'vco', portId: 'in' } }],
      paths: [{ id: 'bass', label: 'Bass', annotation: '', color: '#fff', connectionIds: [cable] }],
    },
  }) as unknown as Project;

test('a desk reads as one patch: other racks under their own ids, a tag of one name once', () => {
  const desk: WiredDesk = {
    atHand: 'a',
    things: [
      { id: 'a', name: 'A', kind: 'rack', project: rack('c') },
      { id: 'b', name: 'B', kind: 'rack', project: rack('c') },
    ],
    cables: [
      {
        id: 'x',
        from: { thing: 'b', instance: 'vco', port: 'out' },
        to: { thing: 'a', instance: 'vco', port: 'in' },
        tags: ['t'],
        loose: { from: false, to: false },
      },
    ],
    tags: [{ id: 't', label: 'bass', annotation: '', color: '#000' }],
  };
  const { patch, instances } = deskPatch(rack('c'), desk);
  assert.deepEqual(
    instances.map(({ id }) => id),
    ['vco', 'b/vco', 'speakers'],
  );
  assert.deepEqual(
    patch.connections.map(({ id, from, to }) => [id, from.instanceId, to.instanceId]),
    [
      ['c', 'vco', 'vco'],
      ['b/c', 'b/vco', 'b/vco'],
      ['x', 'b/vco', 'vco'],
    ],
  );
  assert.deepEqual(
    patch.paths.map(({ label, connectionIds }) => [label, connectionIds]),
    [['Bass', ['c', 'x', 'b/c']]],
  );
});
