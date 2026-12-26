import assert from 'node:assert/strict';
import test from 'node:test';
import { createLift, LIFT_MM } from './lift.ts';

const settle = (lift: ReturnType<typeof createLift>) => {
  let frames = 0;
  while (lift.step(16) && frames < 200) frames++;
  return frames;
};

test('a carried thing rises, sinks back when put down, and both end', () => {
  const lift = createLift();
  lift.carry('a', true);
  assert.equal(lift.of('a'), 0);
  assert.ok(lift.step(16) && lift.of('a') > 0 && lift.of('a') < LIFT_MM);
  assert.ok(settle(lift) < 60);
  assert.equal(lift.of('a'), LIFT_MM);
  lift.carry(null, true);
  assert.ok(settle(lift) < 60);
  assert.equal(lift.of('a'), 0);
});

test('without motion a thing is up and down at once', () => {
  const lift = createLift();
  lift.carry('a', false);
  assert.equal(lift.of('a'), LIFT_MM);
  lift.carry(null, false);
  assert.equal(lift.of('a'), 0);
  assert.equal(lift.step(16), false);
});
