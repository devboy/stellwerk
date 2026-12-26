import assert from 'node:assert/strict';
import test from 'node:test';
import type { Item } from '../../generated/contracts';
import { DOEPFER_CASE, LAKE_BUILT, LAKE_CASE } from '../../model/libraryCases.ts';
import { caseFor, onDesk, proposedSize } from './rackSheet.ts';

test('the case offered holds the widest row and every row, and what it cannot hold is counted', () => {
  const at = (row: number, xHp: number, hp: number): Item => ({
    kind: '',
    row,
    xHp,
    hp,
    name: '',
    maker: '',
    status: 'missing',
    suggestions: [],
  });
  const sheet = { rows: 9, widestHp: 90, items: [at(1, 0, 90), at(9, 0, 4), at(8, 0, 4), at(2, 100, 8)] };
  for (const [entry, rows, desk] of [
    [DOEPFER_CASE, 8, 2],
    [LAKE_CASE, 6, 3],
  ] as const) {
    const size = proposedSize(entry, sheet),
      into = caseFor(LAKE_BUILT, entry, size);
    assert.equal(size.hp, 104);
    assert.equal(into.rows.length, rows);
    assert.equal(onDesk(sheet, into), desk);
  }
});
