import assert from 'node:assert/strict';
import test from 'node:test';
import { deskActions } from './deskActions.ts';
import { deskDoings, type Acts, type Situation } from './doings.ts';
import type { Standing } from './layout.ts';

const standing: Standing[] = [
  {
    thing: { id: 'rack', rack: 'rack', place: { x: 0, z: 0 } },
    name: 'Night Shift',
    size: { width: 500, depth: 400 },
    beside: null,
    place: { x: 0, z: 0 },
  },
  {
    thing: { id: 'octa', gear: 'a/b', place: { x: 0, z: 0 } },
    name: 'Octatrack',
    size: { width: 300, depth: 200 },
    beside: null,
    place: { x: 500, z: 0 },
  },
];
const situation: Situation = {
  chosen: null,
  standing,
  atHand: 'rack',
  shown: true,
  lookOnly: false,
  pointsHolder: () => false,
  closeUp: null,
  hand: 'empty',
  held: null,
  moving: null,
  chosenCable: undefined,
  jacksOf: () => [{ id: 'in', label: 'In', xMm: 0, yMm: 0, direction: 'in' }],
  valueOf: () => undefined,
};
/** The keys that do something in this situation, each with the action that takes it. */
function keys(over: Partial<Situation>) {
  const acts = { choose: { open() {}, gear: [], put() {} }, canTakeAway: () => true } as unknown as Acts;
  const taken = new Map<string, string>();
  for (const action of deskActions(deskDoings({ ...situation, ...over }, acts)))
    for (const key of action.keys ?? []) if (!taken.has(key) && (action.when?.() ?? true)) taken.set(key, action.id);
  return taken;
}

test('a chosen device is taken with G and off the desk with Delete', () => {
  const taken = keys({ chosen: { on: 'thing', thing: 'octa' } });
  assert.deepEqual(
    [taken.get('g'), taken.get('delete'), taken.get('j')],
    ['desk.thing.take', 'desk.thing.takeoff', 'desk.thing.jack'],
  );
});

test('with a cable in the hand the keys still go from thing to thing and Enter plugs in', () => {
  const taken = keys({ hand: 'cable', chosen: { on: 'jack', thing: 'octa', id: 'in' } });
  assert.deepEqual(
    [taken.get('y'), taken.get('j'), taken.get('enter')],
    ['desk.next', 'desk.thing.jack', 'desk.cable.plug'],
  );
  assert.equal(taken.get('g'), undefined);
});

test('with a thing in the hand the arrows move it and Enter puts it down', () => {
  const taken = keys({ held: 'octa', chosen: { on: 'thing', thing: 'octa' } });
  assert.deepEqual(
    [taken.get('arrowleft'), taken.get('enter'), taken.get('y')],
    ['desk.hand.left', 'desk.hand.put', undefined],
  );
});

test('delete removes the chosen cable before anything else', () => {
  const cable = { id: 'c', from: { thing: 'octa', port: 'in' }, to: { thing: 'speakers', port: 'left' } };
  assert.equal(keys({ chosen: { on: 'cable', cable: 'c' }, chosenCable: cable }).get('delete'), 'desk.cable.remove');
});

test('a device that stands on the desk is found by name and gone to', () => {
  const gone: unknown[] = [],
    acts = {
      choose: { open() {}, gear: [], put() {} },
      canTakeAway: () => true,
      goTo: (next: unknown) => gone.push(next),
    } as unknown as Acts;
  const found = deskActions(deskDoings(situation, acts)).find(({ title }) => title === 'Go to Octatrack')!;
  found.run();
  assert.deepEqual(gone, [{ on: 'thing', thing: 'octa' }]);
});

test('G takes the cable holder only while the pointer is on it', () => {
  assert.equal(keys({ pointsHolder: () => true }).get('g'), 'desk.holder.take');
  assert.equal(keys({}).get('g'), undefined);
});
