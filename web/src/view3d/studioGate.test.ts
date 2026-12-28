import assert from 'node:assert/strict';
import { test } from 'node:test';
import { studioGate } from './studioGate.ts';

test('a picture borrows the studio and gives it back, without opening it for the view', () => {
  // Where the choices of this browser are kept.
  Object.assign(globalThis, { window: { localStorage: { getItem: () => null, setItem: () => {} } } });
  studioGate.learn({ renderer: 'SwiftShader' });
  assert.equal(studioGate.held(), 'slow');
  const first = studioGate.borrow(),
    second = studioGate.borrow(true);
  assert.equal(studioGate.seen(), true);
  assert.deepEqual([studioGate.borrowed(), studioGate.held()], [true, 'slow']);
  first();
  first();
  assert.deepEqual([studioGate.borrowed(), studioGate.seen()], [true, true], 'the other one has it still');
  second();
  assert.deepEqual([studioGate.borrowed(), studioGate.seen(), studioGate.held()], [false, false, 'slow']);
});
