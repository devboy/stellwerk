import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskCable, Thing } from '../generated/contracts.ts';
import { meaningOfClick } from './clicks.ts';

const things: Thing[] = [
  { id: 'octa', gear: 'a/b', place: { x: 0, z: 0 } },
  { id: 'other', rack: 'other', place: { x: 0, z: 0 } },
  { id: 'here', rack: 'rack', place: { x: 0, z: 0 } },
];
const cable: DeskCable = { id: 'c', from: { thing: 'octa', port: 'out' }, to: { thing: 'speakers', port: 'left' } };
const now = (over: Partial<Parameters<typeof meaningOfClick>[1]> = {}): Parameters<typeof meaningOfClick>[1] => ({
  hand: 'empty',
  chosen: null,
  rack: 'rack',
  thing: id => things.find(thing => thing.id === id),
  cable: id => (id === cable.id ? cable : undefined),
  gone: () => false,
  ...over,
});

test('a cable in the hand goes into a jack, also into one that has a plug', () => {
  const held = now({ hand: 'cable' });
  assert.deepEqual(meaningOfClick({ on: 'plug', cable: 'c', side: 'to' }, held), { do: 'plug', end: cable.to });
  assert.deepEqual(meaningOfClick({ on: 'thing', thing: 'octa' }, held), { do: 'miss' });
});

test('a plug comes out at the second click, or at once where its jack is gone', () => {
  const plug = { on: 'plug', cable: 'c', side: 'from' } as const;
  assert.equal(meaningOfClick(plug, now()).do, 'choose');
  assert.equal(meaningOfClick(plug, now({ chosen: { on: 'cable', cable: 'c' } })).do, 'pull');
  assert.equal(meaningOfClick(plug, now({ gone: () => true })).do, 'pull');
});

test('another rack is opened by a click, gear is chosen', () => {
  assert.deepEqual(meaningOfClick({ on: 'thing', thing: 'other' }, now()), { do: 'open', thing: 'other' });
  assert.deepEqual(meaningOfClick({ on: 'thing', thing: 'octa' }, now()), {
    do: 'choose',
    chosen: { on: 'thing', thing: 'octa' },
  });
});

test('a rack is chosen by its case like a device; another one comes to hand first', () => {
  assert.deepEqual(meaningOfClick({ on: 'thing', thing: 'here' }, now()), {
    do: 'choose',
    chosen: { on: 'thing', thing: 'here' },
  });
  assert.deepEqual(meaningOfClick({ on: 'thing', thing: 'other' }, now()), { do: 'open', thing: 'other' });
});
