import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { allCablesWords, countCables, shownCablesWords } from './cableCount.ts';

const cables = (...ids: string[]) => ids.map(id => ({ id }));
const rack = { patch: { connections: cables('a', 'b', 'c'), paths: [] } } as unknown as Project;
const desk = cables('x', 'y');

test('the cables of the rack and of the desk are counted apart and named', () => {
  assert.deepEqual(countCables(rack, desk), { rack: 3, desk: 2 });
  assert.equal(allCablesWords(countCables(rack, desk)), '3 in the rack · 2 on the desk');
  assert.equal(allCablesWords(countCables(rack, [])), '3 cables');
});

test('what is shown is counted against the same cables', () => {
  const words = (ids: string[], between = desk) =>
    shownCablesWords(countCables(rack, between, new Set(ids)), countCables(rack, between));
  assert.equal(words(['a', 'b']), '2 of 3 rack cables');
  assert.equal(words(['a', 'b'], []), '2 of 3 cables');
  // A kind of signal reaches onto the desk, and into other racks, which are not counted here.
  assert.equal(words(['a', 'x', 'elsewhere']), '1 of 3 rack cables · 1 of 2 on the desk');
  assert.equal(words([]), 'No cables');
});
