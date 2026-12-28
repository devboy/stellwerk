import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, PlanningWorkspace, RackVersion, Thing } from '../../generated/contracts.ts';
import { listDesks } from './deskList.ts';

const version = (id: string, more: Partial<RackVersion> = {}): RackVersion => ({
  id,
  name: id,
  createdAt: '',
  ...more,
});
const list = {
  versions: [
    version('a'),
    version('a2', { fromId: 'a' }),
    version('b'),
    version('gone', { deletedAt: '2027-01-02T00:00:00.000Z' }),
    version('long gone', { deletedAt: '2026-01-02T00:00:00.000Z' }),
  ],
  patches: [],
} as unknown as PlanningWorkspace;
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
  const { desks, others } = listDesks(of, list);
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

test('a deleted rack counts for nothing, and a desk left long ago stays unseen unless it has a name', () => {
  const left = [{ rack: 'gone' }, { gear: 'x/box' }],
    longAgo = [{ rack: 'long gone' }, { gear: 'x/box' }];
  assert.deepEqual(shape([desk('left', left), desk('before', longAgo), desk('named', longAgo, 'Studio')]).desks, [
    ['left', []],
    ['named', []],
  ]);
  assert.deepEqual(shape([desk('one', [{ rack: 'gone' }, { rack: 'a' }])]).desks, []);
});
