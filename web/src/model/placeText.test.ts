import assert from 'node:assert/strict';
import test from 'node:test';
import type { Row } from '../generated/contracts.ts';
import { readPlace } from './placeText.ts';

const rows = [
  ['a', 'Top 1'],
  ['b', 'Top 2'],
  ['c', 'Middle'],
].map(([id, label]) => ({ id, label, capacityHp: 126 })) as Row[];
const read = (text: string) => {
  const place = readPlace(text, rows, 'c');
  return place && `${place.rowId}${place.xHp}`;
};

test('a place is read the way it is written everywhere else, and shorter', () => {
  assert.deepEqual(['Top 1, HP 12', 'top 2 40', 'middle 10', '7', 'hp 7', 'Top 1'].map(read), [
    'a12',
    'b40',
    'c10',
    'c7',
    'c7',
    'a0',
  ]);
});

test('what is no place in this case is none', () => {
  assert.deepEqual(['', 'top 3 4', 'middle 126', 'bottom', 'middle x'].map(read), [null, null, null, null, null]);
});
