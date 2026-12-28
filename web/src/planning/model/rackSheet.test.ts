import assert from 'node:assert/strict';
import test from 'node:test';
import type { Item } from '../../generated/contracts';
import { CASES, DOEPFER_CASE, FOLD_CASE, LAKE_BUILT, LAKE_CASE } from '../../model/libraryCases.ts';
import { lieOnDesk, otherLook, caseFor, proposedSize, unplaced, willLieOnDesk } from './rackSheet.ts';
import { patched } from '../../model/testProject.ts';

test('the case offered holds the widest row and every row of the file', () => {
  const formats = Array.from({ length: 9 }, () => ({}));
  for (const [entry, rows] of [
    [DOEPFER_CASE, 8],
    [LAKE_CASE, 6],
  ] as const) {
    const size = proposedSize(entry, { formats, widestHp: 90 }),
      into = caseFor(entry, size, formats);
    assert.equal(size.hp, 104);
    assert.equal(into.rows.length, rows);
  }
});

test('a picked module that is wider than in the file, and so has no place, is named before and after', () => {
  const item = (status: Item['status'], xHp: number, hp: number): Item => ({
    kind: '',
    row: status === 'left-out' ? 0 : 1,
    xHp,
    hp,
    name: '',
    maker: '',
    status,
    suggestions: [],
  });
  // The rack as it is built once Erbe-Verb, 18 HP in the file and 20 HP in the library, is picked at the end of a row.
  const project = patched(),
    definition = (id: string, model: string, hp: number) => ({ ...project.definitions[0]!, id, model, hp });
  project.definitions = [definition('erbe', 'Erbe-Verb', 20), definition('maths', 'Maths', 20)];
  project.instances = [
    { id: 'module-1', definitionId: 'maths', status: 'owned', values: {} },
    { id: 'module-2', definitionId: 'erbe', status: 'off-rack', values: {} },
  ];
  project.case = { ...project.case, rows: [{ ...project.case.rows[0]!, capacityHp: 84 }] };
  const list = unplaced([item('found', 0, 20), item('left-out', 0, 4), item('unsure', 66, 18)], project);
  assert.deepEqual(list, [{ name: 'Erbe-Verb', pastEnd: true }]);
  assert.equal(willLieOnDesk(list), 'Erbe-Verb does not fit this case and will lie on the desk.');
  assert.equal(lieOnDesk(list), 'Erbe-Verb did not fit the case and lies on the desk.');
  assert.equal(willLieOnDesk([]), null);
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
