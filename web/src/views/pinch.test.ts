import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPinch, type PinchStep } from './pinch.ts';

const at = (type: string, pointerId: number, clientX: number, isPrimary = pointerId === 1) => ({
  type,
  pointerType: 'touch',
  pointerId,
  isPrimary,
  clientX,
  clientY: 0,
});

test('two fingers pinch, and the one left behind begins nothing', () => {
  const began: number[] = [],
    steps: PinchStep[] = [];
  const pinch = createPinch({ began: id => void began.push(id), moved: step => void steps.push(step) });

  assert.equal(pinch.take(at('pointerdown', 1, 0)), false);
  assert.equal(pinch.take(at('pointerdown', 2, 100)), true);
  assert.deepEqual(began, [1]);
  pinch.take(at('pointermove', 2, 200));
  assert.deepEqual(steps, [{ spread: 2, dx: 50, dy: 0, x: 100, y: 0 }]);
  assert.equal(pinch.take(at('pointerup', 2, 200)), true);
  assert.equal(pinch.take(at('pointermove', 1, 30)), true);
  assert.equal(pinch.take(at('pointerup', 1, 30)), true);
  assert.equal(steps.length, 1);
  assert.equal(pinch.take(at('pointerdown', 1, 0)), false);
});
