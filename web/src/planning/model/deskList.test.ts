import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, RackVersion, Thing } from '../../generated/contracts.ts';
import { listDesks } from './deskList.ts';

const version = (id: string): RackVersion => ({ id, name: id, createdAt: '' });
const families = [
  { rack: version('a'), variations: [version('a2')] },
  { rack: version('b'), variations: [] },
];
const thing = (of: Pick<Thing, 'rack' | 'gear'>): Thing => ({
  id: of.rack ?? of.gear!,
  ...of,
  place: { x: 0, z: 0 },
});
const desk = (id: string, things: Pick<Thing, 'rack' | 'gear'>[], name?: string): Desk => ({
  format: 1,
  id,
  things: things.map(thing),
  cables: [],
  ...(name && { name }),
});
const shape = (of: Desk[]) => {
  const { desks, others } = listDesks(of, families);
  return {
    desks: desks.map(({ desk, racks }) => [desk.id, racks.map(({ id }) => id)]),
    others: others.map(({ version, inset }) => (inset ? `>${version.id}` : version.id)),
  };
};

test('a rack alone on a desk without a name is a rack row', () => {
  assert.deepEqual(shape([desk('one', [{ rack: 'a' }])]), { desks: [], others: ['a', '>a2', 'b'] });
});

test('desks with a name, with more than one thing or only devices stand first with their racks', () => {
  const desks = [
    desk('named', [{ rack: 'a' }], 'Studio'),
    desk('mixed', [{ rack: 'b' }, { gear: 'x/box' }]),
    desk('devices', [{ gear: 'x/box' }]),
    desk('empty', [], 'Rehearsal room'),
  ];
  assert.deepEqual(shape(desks), {
    desks: [
      ['named', ['a']],
      ['mixed', ['b']],
      ['devices', []],
      ['empty', []],
    ],
    // The variation of a rack that stands on a desk is not set under the row before it.
    others: ['a2'],
  });
});

test('a deleted rack counts for nothing, so a desk of deleted racks is a desk of its devices', () => {
  assert.deepEqual(shape([desk('devices', [{ rack: 'gone' }, { gear: 'x/box' }])]).desks, [['devices', []]]);
  assert.deepEqual(shape([desk('one', [{ rack: 'gone' }, { rack: 'a' }])]).desks, []);
  assert.deepEqual(shape([desk('named', [{ rack: 'gone' }], 'Studio')]).desks, [['named', []]]);
});
