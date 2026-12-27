import assert from 'node:assert/strict';
import test from 'node:test';
import { deskUnder, type Met, type Under } from './pickOrder.ts';

const cable: Met = { target: { on: 'cable', cable: '1' }, distance: 900 },
  plug: Met = { target: { on: 'plug', cable: '1', side: 'to' }, distance: 900 },
  body: Met = { target: { on: 'thing', thing: 'tr' }, distance: 800 },
  jack = (distance: number): Met => ({ target: { on: 'jack', thing: 'tr', id: 'in' }, distance });
const met: Under = {
  holding: true,
  ownJack: 1000,
  own: 1000,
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
