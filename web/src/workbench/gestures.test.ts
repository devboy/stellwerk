import assert from 'node:assert/strict';
import test from 'node:test';
import { wheelMotion } from '../rack2d/wheelMotion.ts';
import { lookWords } from './gestures.ts';

const notch = { deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false };

test('each view is told what its own wheel does', () => {
  assert.ok('dx' in wheelMotion(notch));
  assert.match(lookWords('2D', 'Ctrl'), /scroll to move/);
  assert.ok('zoom' in wheelMotion({ ...notch, metaKey: true }));
  assert.match(lookWords('2D', '⌘'), /⌘-scroll to come closer/);
  assert.match(lookWords('3D', 'Ctrl'), /scroll to come closer/);
  assert.doesNotMatch(lookWords('3D', 'Ctrl'), /to move/);
});
