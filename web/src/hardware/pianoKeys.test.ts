import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Keyboard } from '../generated/contracts.ts';
import { keyRises, pianoKeys } from './pianoKeys.ts';

const from = (first: Keyboard['first'], keys: number, widthMm: number): Keyboard => ({
  first,
  keys,
  x: 10,
  y: 20,
  widthMm,
  whiteMm: 140,
  blackMm: 90,
});

test('black keys come in groups of two and three, each over the gap between two white ones', () => {
  const places = (keyboard: Keyboard, pitch: number) =>
    pianoKeys(keyboard)
      .filter(({ black }) => black)
      .map(({ x }) => Math.round((x - 10) / pitch));
  assert.deepEqual(places(from('C', 13, 160), 20), [1, 2, 4, 5, 6]);
  assert.deepEqual(places(from('F', 37, 440), 20), [1, 2, 3, 5, 6, 8, 9, 10, 12, 13, 15, 16, 17, 19, 20]);
});

test('white keys fill the field with a gap between them, and black ones never meet', () => {
  const all = pianoKeys(from('C', 25, 15 * 23.5));
  for (const color of [false, true]) {
    const row = all.filter(({ black }) => black === color);
    row.slice(1).forEach((key, index) => {
      const left = row[index]!;
      assert.ok(key.x - key.width / 2 > left.x + left.width / 2 + 0.5);
    });
  }
  const whites = all.filter(({ black }) => !black);
  assert.equal(whites.length, 15);
  assert.ok(whites[0]!.x - whites[0]!.width / 2 > 10 && whites[14]!.x + whites[14]!.width / 2 < 10 + 15 * 23.5);
  const { white, black } = keyRises(from('C', 25, 15 * 23.5));
  assert.ok(black > white + 10);
});
