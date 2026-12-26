import assert from 'node:assert/strict';
import test from 'node:test';
import { otherCase, sizedCase } from '../model/caseChange.ts';
import { LAKE_CASE, TRAVEL_CASE } from '../model/libraryCases.ts';
import { patched } from '../model/testProject.ts';
import { commonHpBeyond, draftOf, followSaved, isEdited, previewOf, snapHp } from './draft.ts';

test('a drag settles on common widths and stays within the range', () => {
  assert.deepEqual([103, 104.9, 107, 3, 900].map(snapHp), [104, 104, 107, 42, 208]);
  assert.deepEqual(
    [commonHpBeyond(100, 1), commonHpBeyond(104, -1), commonHpBeyond(208, 1), commonHpBeyond(168, 1)],
    [104, 84, 208, 208],
  );
});

test('while the case is made, modules that would not fit stay in place and are marked; those of a removed row are on the desk', () => {
  const base = patched(),
    from = otherCase(LAKE_CASE, TRAVEL_CASE),
    [top, second] = from.rows;
  const project = {
    ...base,
    case: {
      ...from,
      placements: [
        { instanceId: 'a', rowId: top!.id, xHp: 0 },
        { instanceId: 'b', rowId: second!.id, xHp: 100 },
        { instanceId: 'c', rowId: second!.id, xHp: 10 },
      ],
    },
  };
  const narrow = previewOf(project, { from, to: sizedCase(from, { hp: 84, rows: 2, base: true }) }, 126);
  assert.deepEqual(
    narrow.project.case.placements.map(({ instanceId }) => instanceId),
    ['b', 'c'],
  );
  assert.deepEqual(
    narrow.marks.map(mark => 'xHp' in mark && mark.xHp),
    [100],
  );
  assert.equal(narrow.toDesk, 2);
  // The left side of the case stays where it was.
  assert.ok(Math.abs(narrow.project.case.banks[0]!.xMm - -21 * 5.08) < 1e-9);
});

test('a draft starts over when the saved case changes underneath, so that nothing undone comes back', () => {
  const made = sizedCase(otherCase(LAKE_CASE, TRAVEL_CASE), { hp: 84, rows: 2, base: false });
  const tried = { from: made, to: sizedCase(made, { hp: 104, rows: 2, base: false }) };
  assert.equal(followSaved(tried, { ...made, placements: [] }), tried);
  for (const draft of [draftOf(made), tried]) {
    const after = followSaved(draft, LAKE_CASE);
    assert.deepEqual([after.to, isEdited(after)], [LAKE_CASE, false]);
  }
});
