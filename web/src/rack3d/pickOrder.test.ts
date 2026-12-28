import assert from 'node:assert/strict';
import test from 'node:test';
import type { CablePick } from './cablePicker.ts';
import { deskUnder, holderReach, whoseCable, type Met, type Under } from './pickOrder.ts';

const cable: Met = { target: { on: 'cable', cable: '1' }, distance: 900 },
  plug: Met = { target: { on: 'plug', cable: '1', side: 'to' }, distance: 900 },
  body: Met = { target: { on: 'thing', thing: 'tr' }, distance: 800 },
  jack = (distance: number): Met => ({ target: { on: 'jack', thing: 'tr', id: 'in' }, distance });
const met: Under = {
  holding: true,
  ownJack: 1000,
  own: 1000,
  holder: null,
  panel: null,
  cable: null,
  body: () => null,
  blocker: () => Infinity,
};

test('with a cable in hand a jack of the rack wins over the cables, plugs and things in front of it', () => {
  assert.equal(deskUnder({ ...met, cable }), null);
  assert.equal(deskUnder({ ...met, cable: plug }), null);
  assert.equal(deskUnder({ ...met, body: () => body }), null);
  assert.equal(deskUnder({ ...met, panel: { ...body }, cable }), null);
});

test('a jack of another thing nearer than that of the rack still gets the pointer', () => {
  const near = jack(700);
  assert.equal(deskUnder({ ...met, panel: near, cable }), near);
  assert.equal(deskUnder({ ...met, panel: jack(1100) }), null);
});

test('with an empty hand, or with no jack under it, the cable in front is what is pointed at', () => {
  assert.equal(deskUnder({ ...met, holding: false, cable }), cable);
  assert.equal(deskUnder({ ...met, ownJack: null, cable }), cable);
});

test('a cable drawn across a jack of a device is taken by an empty hand only', () => {
  const across = { ...cable, across: true };
  assert.equal(deskUnder({ ...met, holding: false, ownJack: null, panel: jack(950), cable: across }), across);
  const near = jack(950);
  assert.equal(deskUnder({ ...met, ownJack: null, panel: near, cable: across }), near);
});

const plant = (distance: number): Met => ({ target: { on: 'thing', thing: 'studio:plant' }, distance });
/** A pointer beside the rack, on the holder, with the face of nothing under it. */
const atHolder: Under = { ...met, holding: false, ownJack: null, own: Infinity, holder: 800 };

test('the cable holder wins over a plant behind it, and over one about as far off', () => {
  assert.equal(deskUnder({ ...atHolder, body: () => plant(900) }), null);
  assert.equal(deskUnder({ ...atHolder, body: () => plant(798) }), null);
});

test('a plant clearly in front of the holder is what is pointed at', () => {
  const near = plant(600);
  assert.equal(deskUnder({ ...atHolder, body: () => near }), near);
});

test('a cable in front of a device is what is pointed at, the holder in front of a cable is not', () => {
  const lying: Met = { ...cable, distance: 700 };
  assert.equal(deskUnder({ ...atHolder, holder: null, cable: lying, body: () => body }), lying);
  assert.equal(deskUnder({ ...atHolder, holder: 500, cable: lying }), null);
});

/** As picked from the whole desk: the rack's cable under the pointer, one between things only near and in front. */
const picked = (cableId: string, exact: boolean): CablePick => ({
  plug: null,
  cable: { cableId, distance: 1600, exact },
});
const between = (id: string) => id === 'desk-cable';

test('a cable of the rack at hand is left to the rack, which the desk hears how far off it is', () => {
  assert.deepEqual(whoseCable(picked('c1', true), between), { desk: null, own: 1600 });
  assert.deepEqual(whoseCable(picked('desk-cable', false), between), {
    desk: { target: { on: 'cable', cable: 'desk-cable' }, distance: 1600, across: false },
    own: Infinity,
  });
});

test('the cable holder is not taken from behind a cable that the pointer would choose', () => {
  assert.equal(holderReach(Infinity, picked('c1', true), false), 1600);
  assert.equal(holderReach(1500, picked('c1', true), false), 1500);
  assert.equal(holderReach(Infinity, picked('c1', true), true), Infinity);
});
