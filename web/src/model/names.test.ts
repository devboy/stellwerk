import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { createNames, freeName } from './names.ts';

const definition = (id: string, model: string, variant = '', ports: string[] = ['OUT']) => ({
  id,
  model,
  variant,
  manufacturer: 'Maker',
  ports: ports.map(label => ({ id: label, label })),
});
const project = {
  definitions: [
    definition('sm1', 'SM-1 (Battleship Grey)', 'Battleship Grey'),
    definition('metro', 'Metropolix'),
    definition('black', 'Metropolix - Black Panel', 'Black Panel'),
    definition('mix', 'Mix (Black Panel)', 'Black Panel'),
    definition('grit', '100 Grit - black', 'black'),
    definition('xfade', 'Dual Xfade', 'black'),
    definition('gate', 'SYSTEM 100 173 QUAD SIGNAL GATE/ PATCH BAY'),
    definition('swarm', 'Quadrantid Swarm Deluxe Edition'),
    definition('steppy', 'Steppy', '', [
      'OUT A (Track A gate output)',
      'Clock (input)',
      'Clock (output)',
      'Reset',
      'Reset (all)',
    ]),
  ],
  instances: ['sm1', 'metro', 'black', 'grit', 'xfade', 'gate', 'swarm', 'steppy']
    .map(id => ({ id, definitionId: id, status: 'owned' }))
    .concat(
      [
        ['desk', 'off-rack'],
        ['right', 'owned'],
        ['below', 'owned'],
        ['left', 'owned'],
      ].map(([id, status]) => ({ id: id!, definitionId: 'mix', status: status! })),
    ),
  case: {
    rows: [{ id: 'top' }, { id: 'bottom' }],
    banks: [],
    placements: [
      ['right', 'top', 40],
      ['left', 'top', 2],
      ['below', 'bottom', 0],
    ].map(([instanceId, rowId, xHp]) => ({ instanceId, rowId, xHp })),
  },
} as unknown as Project;
const names = createNames(project),
  jack = (portId: string) => names.jack({ instanceId: 'steppy', portId });

test('drops the variant unless another module would read the same', () => {
  assert.deepEqual(['sm1', 'metro', 'black', 'grit', 'xfade'].map(names.module), [
    'SM-1',
    'Metropolix',
    'Metropolix - Black Panel',
    '100 Grit',
    'Dual Xfade',
  ]);
});

test('numbers several of the same module in reading order, the desk last', () => {
  assert.deepEqual(['left', 'right', 'below', 'desk'].map(names.module), ['Mix #1', 'Mix #2', 'Mix #3', 'Mix #4']);
});

test('drops the explanation of a jack unless it tells two jacks apart', () => {
  assert.deepEqual(
    ['OUT A (Track A gate output)', 'Clock (input)', 'Clock (output)', 'Reset', 'Reset (all)'].map(jack),
    ['OUT A', 'Clock (input)', 'Clock (output)', 'Reset', 'Reset (all)'],
  );
  assert.equal(
    names.inFull({ instanceId: 'steppy', portId: 'OUT A (Track A gate output)' }),
    'Maker Steppy, OUT A (Track A gate output)',
  );
});

test('long catalogue names become what people say', () => {
  assert.deepEqual(['gate', 'swarm'].map(names.module), ['System 100 173', 'Quadrantid Swarm']);
  assert.equal(names.place({ instanceId: 'gate', portId: 'OUT' }), 'System 100 173 · OUT');
});

test('a taken name is counted up', () => {
  assert.equal(
    freeName('Idea', name => ['Idea', 'Idea 2'].includes(name)),
    'Idea 3',
  );
});
