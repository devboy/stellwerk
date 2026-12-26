import assert from 'node:assert/strict';
import test from 'node:test';
import { newCase } from '../model/caseChange.ts';
import { CASES } from '../model/libraryCases.ts';
import { drawCases } from './casePictures.ts';

test('every kind of case shows in its picture, a wider one wider, all inside their frames', () => {
  const offered = [...CASES.map(entry => newCase(entry)), newCase(CASES[0]!, { hp: 168, rows: 2 })];
  const shown = drawCases(offered, 96, 60).map(({ pixels, width }) => {
    const columns = new Set<number>();
    for (let at = 3; at < pixels.length; at += 4) if (pixels[at]) columns.add((at >> 2) % width);
    return columns.size;
  });
  for (const columns of shown) assert.ok(columns > 20 && columns < 96, String(shown));
  assert.ok(shown.at(-1)! > shown[0]!, String(shown));
});
