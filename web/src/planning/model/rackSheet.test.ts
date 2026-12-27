import assert from 'node:assert/strict';
import test from 'node:test';
import type { Item } from '../../generated/contracts';
import { CASES, DOEPFER_CASE, FOLD_CASE, LAKE_BUILT, LAKE_CASE } from '../../model/libraryCases.ts';
import { caseFor, onDesk, otherLook, proposedSize } from './rackSheet.ts';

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
  const formats = Array.from({ length: 9 }, () => ({}));
  const sheet = { rows: 9, formats, widestHp: 90, items: [at(1, 0, 90), at(9, 0, 4), at(8, 0, 4), at(2, 100, 8)] };
  for (const [entry, rows, desk] of [
    [DOEPFER_CASE, 8, 2],
    [LAKE_CASE, 6, 3],
  ] as const) {
    const size = proposedSize(entry, sheet),
      into = caseFor(entry, size, formats);
    assert.equal(size.hp, 104);
    assert.equal(into.rows.length, rows);
    assert.equal(onDesk(sheet, into), desk);
  }
});

test('an odd number of rows leaves the last row of a folding case empty, as both halves are alike', () => {
  const formats = [{}, {}, {}];
  const into = caseFor(FOLD_CASE, proposedSize(FOLD_CASE, { formats, widestHp: 90 }), formats);
  assert.deepEqual(
    into.rows.map(({ label, capacityHp }) => [label, capacityHp]),
    [
      ['Upper 1', 104],
      ['Upper 2', 104],
      ['Lower 1', 104],
      ['Lower 2', 104],
    ],
  );
});

test('a file with a 1U row is offered a case with that row, where the file has it', () => {
  const formats = [{}, { format: '1u-pulplogic' as const }, {}];
  const into = caseFor(DOEPFER_CASE, proposedSize(DOEPFER_CASE, { formats, widestHp: 84 }), formats);
  assert.deepEqual(
    into.rows.map(({ format }) => format),
    [undefined, '1u-pulplogic', undefined],
  );
  assert.equal(into.name, 'Own case');
});

test('a new case has nothing but what its kind says', () => {
  for (const entry of CASES) {
    const into = caseFor(entry, entry.usual, []);
    assert.equal(into.name, entry.name);
    assert.deepEqual(into.placements, []);
    assert.equal(into.otherLimits, undefined);
    // Only the maker of a kind has something to note about it.
    assert.deepEqual(into.sourceNotes, entry === LAKE_CASE ? LAKE_BUILT.sourceNotes : []);
  }
});

test('a colour the library does not have is said, with those it has', () => {
  assert.equal(
    otherLook({ askedLook: 'silver', looks: ['Black'] }),
    'The library has it only in black; the file says silver.',
  );
  assert.equal(otherLook({ askedLook: 'white' }), 'The library has it in one look only; the file says white.');
});
