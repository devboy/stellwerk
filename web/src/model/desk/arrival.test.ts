import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, DeskCable, Thing } from '../../generated/contracts.ts';
import { asHere, deskDifferences, deskOps, deskWords, meetingDesk } from './arrival.ts';

const place = (x: number) => ({ x, z: 0 });
const rack = (id: string, name: string, x = 0): Thing => ({ id, rack: name, place: place(x) });
const gear = (id: string, x: number, values?: Thing['values']): Thing => ({
  id,
  gear: 'maker/mixer',
  place: place(x),
  ...(values && { values }),
});
const cable = (id: string, from: string, to: string): DeskCable => ({
  id,
  from: { thing: from, port: 'out' },
  to: { thing: to, port: 'in' },
});
const desk = (id: string, things: Thing[], cables: DeskCable[] = []): Desk => ({ format: 1, id, things, cables });

/** Their desk with two racks and a mixer, as it was sent; here the racks have other names. */
const theirs = desk(
  'on-rack',
  [rack('a', 'rack'), rack('b', 'drums', 40), gear('g', -20, { level: 3 })],
  [cable('c', 'a', 'g'), cable('d', 'b', 'g')],
);
const here = (id: string) => ({ rack: 'low-end', drums: 'drums-2' })[id]!;

test('a desk that meets none of one’s own is made anew with the racks as they are called here', () => {
  assert.equal(meetingDesk([desk('x', [rack('r', 'rack')])], new Set(['low-end', 'drums-2'])), null);
  const next = asHere(theirs, null, 'new', here);
  assert.equal(next.id, 'new');
  assert.deepEqual(
    next.things.map(thing => thing.rack),
    ['low-end', 'drums-2', undefined],
  );
  assert.deepEqual(
    deskOps(desk('new', []), next).map(op => Object.keys(op)[0]),
    ['put', 'put', 'put', 'connect', 'connect'],
  );
});

test('a desk that holds one of the racks is changed thing by thing, under one’s own ids', () => {
  const mine = desk(
    'mine',
    [rack('one', 'low-end'), gear('m', -20, { level: 5, pan: 1 }), { id: 'old', gear: 'maker/box', place: place(9) }],
    [cable('c', 'one', 'm'), cable('e', 'old', 'm')],
  );
  assert.equal(meetingDesk([desk('x', []), mine], new Set(['low-end', 'drums-2'])), mine);
  const next = asHere(theirs, mine, 'unused', here);
  const found = deskDifferences(mine, next);
  assert.deepEqual(
    deskWords(
      next,
      found,
      thing => thing.rack ?? thing.gear!,
      end => `${end.thing} ${end.port}`,
    ),
    [
      'maker/box is gone from the desk',
      'drums-2 is new on the desk',
      'Knobs of maker/mixer are set differently',
      'New cable: b out → m in',
      'Cable gone: old out → m in',
    ],
  );
  // Cables that go are pulled before their things, new ones come last, and a knob back to how it comes is forgotten.
  assert.deepEqual(deskOps(mine, next), [
    { disconnect: { cable: 'e' } },
    { takeAway: { thing: 'old' } },
    { set: { thing: 'm', values: { level: 3 }, forget: ['pan'] } },
    { put: { thing: { id: 'b', rack: 'drums-2', place: place(40) } } },
    { connect: { cable: cable('d', 'b', 'm') } },
  ]);
  assert.deepEqual(deskDifferences(next, asHere(theirs, next, 'unused', here)), [], 'opened again, nothing differs');
});

test('where the studio stands comes along, and a desk that says nothing of it leaves one’s own', () => {
  const mine = { ...desk('mine', [rack('one', 'low-end')]), studio: [{ kind: 'lamp', off: true }] },
    moved = { ...desk('t', [rack('a', 'rack')]), studio: [{ kind: 'plant', place: place(-20) }] };
  const here = () => 'low-end';
  assert.deepEqual(deskOps(mine, asHere(moved, mine, 'x', here)), [
    { studio: { kind: 'lamp' } },
    { studio: { kind: 'plant', place: place(-20) } },
  ]);
  assert.deepEqual(deskOps(mine, asHere(desk('t', [rack('a', 'rack')]), mine, 'x', here)), []);
});

test('the tags of the cables come along, are told, and are put on once every cable is plugged in', () => {
  const said = (id: string, label: string) => ({ id, label, annotation: '', color: '#fff' }),
    things = [rack('a', 'low-end'), gear('g', 9)],
    tagged = (cable: DeskCable, ...tags: string[]) => ({ ...cable, tags });
  const mine: Desk = {
      ...desk('mine', things, [tagged(cable('c', 'a', 'g'), 'old', 'both'), tagged(cable('e', 'g', 'a'), 'both')]),
      tags: [said('old', 'Old'), said('both', 'Both')],
    },
    next: Desk = {
      ...desk('mine', things, [tagged(cable('c', 'a', 'g'), 'both'), tagged(cable('d', 'g', 'speakers'), 'new')]),
      tags: [said('both', 'Both'), said('new', 'New')],
    };
  assert.deepEqual(deskOps(mine, next), [
    { disconnect: { cable: 'e' } },
    { connect: { cable: cable('d', 'g', 'speakers') } },
    { dropTag: { tag: 'old' } },
    { tag: { tag: { ...said('new', 'New'), connectionIds: ['d'] } } },
  ]);
  assert.deepEqual(
    deskDifferences(mine, next).map(({ kind }) => kind),
    ['plugged', 'unplugged', 'retagged'],
  );
  // The same cable plugged in elsewhere comes back without its tags, so they are put on again.
  const moved: Desk = { ...next, cables: [next.cables[0]!, tagged(cable('d', 'a', 'speakers'), 'new')] };
  assert.deepEqual(deskOps(next, moved).at(-1), { tag: { tag: { ...said('new', 'New'), connectionIds: ['d'] } } });
  assert.deepEqual(deskOps(mine, mine), []);
});

test('the name of a desk comes with it, and one without leaves one’s own', () => {
  const mine = { ...desk('on-rack', [rack('a', 'low-end')]), name: 'Studio' },
    named = { ...theirs, name: 'Live set' };
  assert.equal(asHere(theirs, mine, 'new', here).name, 'Studio');
  assert.equal(asHere(named, mine, 'new', here).name, 'Live set');
  // Brought in as a desk of its own, it is called as it was.
  assert.deepEqual(deskOps(desk('new', []), asHere(named, null, 'new', here)).at(-1), { rename: { name: 'Live set' } });
});
