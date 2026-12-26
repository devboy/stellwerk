import assert from 'node:assert/strict';
import test from 'node:test';
import { colorName, PALETTE, toneOf } from './cableColor.ts';

test('every colour a cable comes in has a name of its own, and only black and white can get lost', () => {
  assert.equal(new Set(PALETTE.map(colorName)).size, PALETTE.length);
  assert.deepEqual(
    PALETTE.flatMap(color => (toneOf(color) ? [`${colorName(color)} is ${toneOf(color)}`] : [])),
    ['white is light', 'black is dark'],
  );
});
