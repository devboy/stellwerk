import assert from 'node:assert/strict';
import test from 'node:test';
import type { Case } from '../generated/contracts.ts';
import { TRAVEL_LIMITS } from '../generated/contracts.ts';
import { travelCase, travelSize } from './travelCase.ts';

const caseOf = (size: Parameters<typeof travelCase>[0], previous?: Case): Case => ({
  body: 'travel',
  name: 'Travel case',
  placements: [],
  sourceNotes: [],
  geometryConfidence: 'generic',
  ...travelCase(size, previous),
});
const ids = (value: Case) => value.rows.map(row => row.id);

test('every size is read back from banks and rows', () => {
  for (let hp = TRAVEL_LIMITS.hp.min; hp <= TRAVEL_LIMITS.hp.max; hp += 1)
    for (let rows = 1; rows <= 6; rows += 1)
      for (const base of [false, true]) {
        const made = caseOf({ hp, rows, base });
        assert.deepEqual(travelSize(made), { hp, rows, base });
        assert.equal(made.rows.length, rows + (base ? 2 : 0));
        assert.equal(new Set(ids(made)).size, made.rows.length);
      }
});

test('the banks follow on each other and the angled one ends where the flat one begins', () => {
  const [upright, angled, flat] = caseOf({ hp: 104, rows: 3, base: true }).banks;
  assert.ok(upright!.yMm - 3 * 133.35 > angled!.yMm);
  assert.ok(Math.abs(angled!.yMm - 133.35 * Math.SQRT1_2 - flat!.yMm) < 0.02);
  assert.ok(Math.abs(angled!.zMm + 133.35 * Math.SQRT1_2 - flat!.zMm) < 0.02);
});

test('a new row is on top and the others keep their ids', () => {
  const before = caseOf({ hp: 104, rows: 2, base: true });
  const after = caseOf({ hp: 126, rows: 3, base: true }, before);
  assert.deepEqual(ids(after).slice(1), ids(before));
  assert.deepEqual(ids(caseOf({ hp: 84, rows: 1, base: false }, after)), [ids(before)[1]]);
});

test('sizes outside the table are brought to the nearest one', () => {
  assert.deepEqual(travelSize(caseOf({ hp: 9, rows: 12, base: false })), { hp: 42, rows: 6, base: false });
});

test('rows of another case go on by their number from the top', () => {
  const own: Case = { ...caseOf({ hp: 126, rows: 5, base: false }), body: undefined };
  assert.deepEqual(ids(caseOf({ hp: 104, rows: 3, base: true }, own)), ids(own));
});
