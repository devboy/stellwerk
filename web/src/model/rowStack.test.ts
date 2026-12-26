import assert from 'node:assert/strict';
import test from 'node:test';
import type { Case } from '../generated/contracts.ts';
import { asBuilt, caseWithoutRow, caseWithRow, makersWord, sameCase, sizedCase, sizeOf } from './caseChange.ts';
import { DOEPFER_CASE, FOLD_CASE, LAKE_BUILT } from './libraryCases.ts';

const doepfer: Case = DOEPFER_CASE.taking({ ...LAKE_BUILT, specification: undefined });
const heights = ({ rows }: Case, bankId: string) =>
  rows.filter(row => row.bankId === bankId).map(row => [row.format ?? '3U', row.offsetMm]);

test('a 1U row makes a maker’s case the user’s own, and taking it away gives the maker’s case back', () => {
  const made = sizedCase(doepfer, { hp: 104, rows: 2, base: false }),
    withRow = caseWithRow(made, 1, '1u-intellijel');
  assert.equal(withRow.name, 'Own case');
  assert.deepEqual(heights(withRow, 'bank-upright'), [
    ['3U', 0],
    ['1u-intellijel', 133.35],
    ['3U', 177.8],
  ]);
  // It grew upwards, by the height of the row.
  assert.equal(withRow.banks[0]!.yMm, made.banks[0]!.yMm + 44.45);
  const back = caseWithoutRow(withRow, withRow.rows[1]!.id);
  assert.ok(sameCase(back, made));
  assert.equal(back.name, made.name);
  assert.deepEqual(back.limits, made.limits);
});

test('a maker’s case loses the maker’s figures with a 1U row, and a folding case keeps its name', () => {
  const lake = caseWithRow(LAKE_BUILT, 0, '1u-intellijel');
  assert.equal(makersWord(lake), undefined);
  assert.equal(lake.limits, undefined);
  assert.equal(lake.body, 'lake');
  assert.deepEqual(asBuilt(lake).specification, LAKE_BUILT.specification);
  assert.equal(caseWithRow(FOLD_CASE.taking(doepfer), 0, '1u-intellijel').name, FOLD_CASE.name);
});

test('1U rows stay through resizing: one on top stays on top, one between keeps the rows below it', () => {
  const two = sizedCase(doepfer, { hp: 104, rows: 2, base: false });
  const both = caseWithRow(caseWithRow(two, 1, '1u-pulplogic'), 0, '1u-intellijel');
  const taller = sizedCase(both, { hp: 126, rows: 3, base: false });
  assert.deepEqual(
    taller.rows.map(row => row.format ?? '3U'),
    ['1u-intellijel', '3U', '3U', '1u-pulplogic', '3U'],
  );
  assert.ok(taller.rows.every(row => row.capacityHp === 126));
  assert.equal(sizeOf(taller)!.rows, 3);
});

test('both halves of a folding case get the row at the same distance from the hinge', () => {
  const fold = sizedCase(FOLD_CASE.taking(doepfer), { hp: 104, rows: 2, angle: 80 }),
    made = caseWithRow(fold, 0, '1u-intellijel');
  assert.deepEqual(
    heights(made, 'bank-upper').map(([format]) => format),
    ['1u-intellijel', '3U', '3U'],
  );
  assert.deepEqual(
    heights(made, 'bank-lower').map(([format]) => format),
    ['3U', '3U', '1u-intellijel'],
  );
  assert.ok(sameCase(caseWithoutRow(made, made.rows[0]!.id), fold));
});
