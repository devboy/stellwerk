import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, RackVersion } from '../../generated/contracts.ts';
import { deskInSight, sparingUnseen } from './inSight.ts';
import { goesByItself, staysWithout } from './leftDesk.ts';

const place = { x: 0, z: 0 };
const cable = (id: string, from: string, to: string, tags: string[] = []) => ({
  id,
  from: { thing: from, port: 'out' },
  to: { thing: to, port: 'in' },
  tags,
});
const word = (id: string) => ({ id, label: id, annotation: '', color: '#ffffff' });
const desk: Desk = {
  format: 3,
  id: 'd',
  things: [
    { id: 't-low', rack: 'low', place },
    { id: 't-high', rack: 'high', place },
    { id: 'box', gear: 'maker/box', place },
  ],
  cables: [
    cable('a', 't-low', 'box', ['both', 'lows']),
    cable('b', 'box', 'speakers', ['both']),
    cable('c', 't-high', 'box'),
  ],
  tags: [word('both'), word('lows'), word('on-none')],
};

test('a deleted rack is not seen on its desk, nor its cables and the tags only they have', () => {
  const seen = deskInSight(desk, new Set(['low']));
  assert.deepEqual(
    [seen.things.map(({ id }) => id), seen.cables.map(({ id }) => id), seen.tags!.map(({ id }) => id)],
    [
      ['t-high', 'box'],
      ['b', 'c'],
      ['both', 'on-none'],
    ],
  );
  assert.equal(deskInSight(desk, new Set(['elsewhere'])), desk);
});

test('what is done to the tags one sees leaves the unseen cables tagged', () => {
  const seen = deskInSight(desk, new Set(['low'])),
    tag = { ...word('both'), label: 'renamed', connectionIds: ['b', 'c'] };
  assert.deepEqual(
    sparingUnseen([{ tag: { tag } }, { dropTag: { tag: 'both' } }, { dropTag: { tag: 'on-none' } }], desk, seen),
    [
      { tag: { tag: { ...tag, connectionIds: ['b', 'c', 'a'] } } },
      { tag: { tag: { ...word('both'), connectionIds: ['a'] } } },
      { dropTag: { tag: 'on-none' } },
    ],
  );
});

test('a desk stays in view if devices are left there and no rack', () => {
  assert.equal(staysWithout(desk, new Set(['low'])), false);
  assert.equal(staysWithout(desk, new Set(['low', 'high'])), true);
  assert.equal(staysWithout(deskInSight(desk, new Set(['low'])), new Set(['high'])), true);
  assert.equal(staysWithout({ ...desk, things: desk.things.slice(0, 1) }, new Set(['low'])), false);
});

test('a desk is listed by itself once its racks are deleted, but not what was left behind before one could see it', () => {
  const rack = (id: string, deletedAt?: string): RackVersion => ({
    id,
    name: id,
    createdAt: '',
    ...(deletedAt && { deletedAt }),
  });
  const before = '2026-12-27T23:59:59.000Z',
    since = '2026-12-28T09:00:00.000Z';
  assert.equal(goesByItself(desk, [rack('low', since), rack('high')]), false);
  assert.equal(goesByItself(desk, [rack('low', before), rack('high', since)]), true);
  assert.equal(goesByItself(desk, [rack('low', before), rack('high', before)]), false);
  assert.equal(goesByItself({ ...desk, things: desk.things.slice(2) }, []), true);
});
