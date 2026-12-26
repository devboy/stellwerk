import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { followStream } from '../../spatial/signal/followStream.ts';
import { readSignals } from '../../spatial/signal/signalGraph.ts';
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
        loose: { from: false, to: false },
      },
    ],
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
    [['Bass', ['c', 'b/c']]],
  );
});

test('a signal is followed from a sequencer through one HDMI cable and the module behind it', () => {
  const jack = (id: string, direction: 'in' | 'out', signal: string) => ({
    id,
    label: id,
    xMm: 0,
    yMm: 0,
    direction,
    signal,
  });
  const hand = {
    definitions: [
      { id: 'pipe', ports: [jack('hdmi', 'in', 'CV / gate / clock'), jack('cv1', 'out', 'CV')] },
      { id: 'voice', ports: [jack('pitch', 'in', 'CV')] },
    ],
    instances: [
      { id: 'breakout', definitionId: 'pipe', status: 'owned', values: {} },
      { id: 'voice', definitionId: 'voice', status: 'owned', values: {} },
    ],
    case: { rows: [], banks: [], placements: [] },
    patch: {
      connections: [
        { id: 'cv', from: { instanceId: 'breakout', portId: 'cv1' }, to: { instanceId: 'voice', portId: 'pitch' } },
      ],
      paths: [],
    },
  } as unknown as Project;
  const sequencer = {
    id: 'seq',
    name: 'Sequencer',
    kind: 'gear',
    gear: {
      manufacturer: 'm',
      model: 'n',
      body: { widthMm: 300 },
      top: { ports: [] },
      back: { ports: [jack('pipe', 'out', 'CV / gate / clock')] },
    },
  } as unknown as WiredDesk['things'][number];
  const desk: WiredDesk = {
    atHand: 'a',
    things: [{ id: 'a', name: 'A', kind: 'rack', project: hand }, sequencer],
    cables: [
      {
        id: 'link',
        from: { thing: 'seq', port: 'pipe' },
        to: { thing: 'a', instance: 'breakout', port: 'hdmi' },
        loose: { from: false, to: false },
      },
    ],
  };
  const graph = readSignals(deskPatch(hand, desk));
  assert.equal(followStream(graph, null, 'onwards', null), 'link');
  assert.equal(followStream(graph, 'link', 'onwards', null), 'cv');
  assert.equal(followStream(graph, 'cv', 'back', null), 'link');
});
