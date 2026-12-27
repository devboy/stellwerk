import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allOrNothing } from './allOrNothing.ts';
import type { Desk, Thing } from '../../generated/contracts.ts';
import { asHere } from '../../model/desk/arrival.ts';
import { proposed, racksOfTwin, type Member } from './deskArrival.ts';

const further = { found: { relation: 'further' } } as Member;

test('a locked rack is not offered to be overwritten by the newer one', () => {
  assert.equal(proposed(further, false), 'take');
  assert.equal(proposed(further, true), 'variation');
});

test('work that fails part way is taken back, the last step first', async () => {
  const back: string[] = [];
  const failing = allOrNothing(async did => {
    did(() => back.push('rack'));
    did(() => back.push('note'));
    throw new Error('refused');
  });
  await assert.rejects(failing, /refused/);
  assert.deepEqual(back, ['note', 'rack']);
  assert.equal(
    await allOrNothing(async did => {
      did(() => back.push('kept'));
      return true;
    }),
    true,
  );
  assert.equal(back.length, 2);
});

test('a desk is known again by what stands on it, under the names its racks have here, until something on it changes', () => {
  const place = { x: 0, z: 0 };
  const theirs: Desk = {
    format: 1,
    id: 'theirs',
    things: [
      { id: 'left', rack: 'rack', place },
      { id: 'right', rack: 'drums', place: { x: 40, z: 0 } },
      { id: 'box', gear: 'maker/box', place: { x: 20, z: 0 } },
    ],
    cables: [{ id: 'c', from: { thing: 'left', instance: 'a', port: 'out' }, to: { thing: 'box', port: 'in' } }],
  };
  const mine = asHere(theirs, null, 'mine', rack => `my ${rack}`),
    [left, right, box] = mine.things as [Thing, Thing, Thing];
  assert.deepEqual(
    [...racksOfTwin(theirs, mine)!],
    [
      ['rack', 'my rack'],
      ['drums', 'my drums'],
    ],
  );
  for (const changed of [
    { ...mine, things: [left, right, { ...box, place: { x: 21, z: 0 } }] },
    { ...mine, things: [left, box] },
    { ...mine, things: [...mine.things, { id: 'more', gear: 'maker/box', place }] },
    { ...mine, cables: [] },
  ])
    assert.equal(racksOfTwin(theirs, changed), null);
});
