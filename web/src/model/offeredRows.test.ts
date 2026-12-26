import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition, Project } from '../generated/contracts.ts';
import { newInstance, planDrop, projectWithHand, putDown, type ModulesInHand } from './moduleInHand.ts';
import { isOffered } from './offeredRows.ts';
import { caseWithRow } from './caseChange.ts';
import { DOEPFER_CASE, LAKE_BUILT } from './libraryCases.ts';
import { patched } from './testProject.ts';

const tile: Definition = {
  id: 'tile',
  manufacturer: 'Maker',
  model: 'Tile',
  variant: '',
  hp: 6,
  panelHeightMm: 39.65,
  ports: [],
  controls: [],
  sources: [],
};

test('a 1U module in the hand opens a row at every place, and only the one it is put into stays', () => {
  const project: Project = {
    ...patched(),
    case: DOEPFER_CASE.taking({ ...LAKE_BUILT, specification: undefined, placements: [] }),
    instances: [],
  };
  project.case.placements = [];
  const added = newInstance(tile.id),
    hand: ModulesInHand = {
      ids: [added.id],
      leader: added.id,
      grip: null,
      added: [added],
      definitions: [tile],
      formation: null,
      turned: false,
    };
  const shown = projectWithHand(project, hand),
    offered = shown.case.rows.filter(row => isOffered(row.id));
  // Above and below every upright row; the base takes none.
  assert.equal(offered.length, project.case.rows.filter(row => row.bankId === 'bank-upright').length + 1);
  const three = shown.case.rows.find(row => !row.format)!;
  assert.match(planDrop(shown, hand, { on: 'row', rowId: three.id, xHp: 0 }).error!, /1U/);
  const made = putDown(project, hand, planDrop(shown, hand, { on: 'row', rowId: offered[1]!.id, xHp: 3 }));
  const rows = made.case.rows.filter(row => row.format);
  assert.equal(rows.length, 1);
  assert.ok(!isOffered(rows[0]!.id));
  assert.deepEqual(made.case.placements, [{ instanceId: added.id, rowId: rows[0]!.id, xHp: 3 }]);
  assert.equal(made.case.name, 'Own case');
});

test('a 1U and a 3U module from the desk go back as one block, each into a row of its format', () => {
  const three: Definition = { ...tile, id: 'three', panelHeightMm: 128.5 },
    base = DOEPFER_CASE.taking({ ...LAKE_BUILT, specification: undefined, placements: [] }),
    waiting = [tile, three].map(({ id }) => newInstance(id)),
    project: Project = {
      ...patched(),
      definitions: [tile, three],
      instances: waiting,
      case: { ...caseWithRow(base, 0, '1u-intellijel'), placements: [] },
    };
  const ids = waiting.map(({ id }) => id),
    hand: ModulesInHand = { ids, leader: ids[1]!, grip: null, added: [], formation: null, turned: false };
  const tall = project.case.rows.find(row => !row.format)!,
    plan = planDrop(projectWithHand(project, hand), hand, { on: 'row', rowId: tall.id, xHp: 4 });
  assert.equal(plan.error, null);
  const places = putDown(project, hand, plan).case.placements;
  assert.deepEqual(
    places.map(({ rowId, xHp }) => [rowId, xHp]).sort(),
    [
      [project.case.rows[0]!.id, 4],
      [tall.id, 4],
    ].sort(),
  );
});
