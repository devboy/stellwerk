import assert from 'node:assert/strict';
import test from 'node:test';
import { wheelMotion, type WheelInput } from './wheelMotion.ts';

const wheel = (input: Partial<WheelInput>) =>
  wheelMotion({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...input });

test('two fingers pan both ways, a pinch or Cmd zooms', () => {
  assert.deepEqual(wheel({ deltaX: 12, deltaY: -7 }), { dx: -12, dy: 7 });
  for (const key of ['ctrlKey', 'metaKey'] as const) {
    const zoomIn = wheel({ deltaY: -5, [key]: true });
    assert.ok('zoom' in zoomIn && zoomIn.zoom > 1);
  }
});

test('one notch of a mouse wheel zooms by a step, not to the limit', () => {
  const notch = wheel({ deltaY: 120, ctrlKey: true });
  assert.ok('zoom' in notch && notch.zoom > 0.7 && notch.zoom < 0.85);
  assert.deepEqual(wheel({ deltaY: 120, ctrlKey: true }), wheel({ deltaY: 3, deltaMode: 1, ctrlKey: true }));
});

test('Shift turns a plain mouse wheel sideways', () => {
  assert.deepEqual(wheel({ deltaY: 100, shiftKey: true }), { dx: -100, dy: 0 });
  assert.deepEqual(wheel({ deltaX: 100, shiftKey: true }), { dx: -100, dy: -0 });
});
