import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Desk } from '../../generated/contracts.ts';
import { cablesInto } from './around.ts';

const cable = (id: string, from: string, to: string) => ({
  id,
  from: { thing: from, port: 'a' },
  to: { thing: to, port: 'b' },
  color: '#fff',
  annotation: '',
});
const desk = (id: string, racks: string[], cables: ReturnType<typeof cable>[]) =>
  ({
    format: 2,
    id,
    things: [...racks.map(rack => ({ id: `at-${rack}`, rack })), { id: 'box', gear: 'maker/box' }],
    cables,
  }) as unknown as Desk;

test('the cables into a rack are counted on whichever desk it stands, open or not', () => {
  const desks = [
    desk('one', ['open'], [cable('1', 'at-open', 'box')]),
    desk('two', ['other'], [cable('2', 'box', 'at-other'), cable('3', 'at-other', 'box'), cable('4', 'box', 'box')]),
  ];
  assert.equal(cablesInto(desks, [{ id: 'open' }]), 1);
  assert.equal(cablesInto(desks, [{ id: 'other' }]), 2);
  assert.equal(cablesInto(desks, [{ id: 'open' }, { id: 'other' }]), 3);
  assert.equal(cablesInto(desks, [{ id: 'alone' }]), 0);
});
