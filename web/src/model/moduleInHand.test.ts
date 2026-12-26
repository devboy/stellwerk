import assert from 'node:assert/strict';
import test from 'node:test';
import { describeDrop } from './dropDescription.ts';
import {
  copiesInHand,
  fittingPlaces,
  heldInPlace,
  offsetsInHand,
  planDrop,
  projectWithHand,
  putDown,
  stretchesOf,
  type Aim,
  type ModulesInHand,
} from './moduleInHand.ts';
import { pushUndoSnapshot, recordUndoApplied } from '../client/projectHistory.ts';
import { cable, patched } from './testProject.ts';

// Four modules of 8 HP at 0, 8, 16 and 24 in a row of 84 HP, and an empty row below.
const project = patched();
project.case.rows.push({ ...project.case.rows[0]!, id: 's', label: 'Low' });
const hold = (...ids: string[]): ModulesInHand => ({
  ids,
  leader: ids[0]!,
  grip: null,
  added: [],
  formation: null,
  turned: false,
});
const row = (xHp: number, rowId = 'r'): Aim => ({ on: 'row', rowId, xHp });
const places = (next: typeof project) =>
  Object.fromEntries(next.case.placements.map(({ instanceId, rowId, xHp }) => [instanceId, `${rowId}${xHp}`]));

test('a block keeps its arrangement and lands as one change', () => {
  const hand = hold('b', 'c'),
    plan = planDrop(project, hand, row(40, 's'));
  assert.equal(plan.error, null);
  assert.deepEqual(places(putDown(project, hand, plan)), { a: 'r0', b: 's40', c: 's48', d: 'r24' });
});

test('back where it was changes nothing, and gives back the very same project', () => {
  const hand = hold('b'),
    plan = planDrop(project, hand, row(8));
  assert.equal(plan.changes, false);
  assert.equal(putDown(project, hand, plan), project);
});

test('neighbours slide only as far as needed, and it is said before', () => {
  const hand = hold('a'),
    plan = planDrop(project, hand, row(26));
  assert.equal(plan.error, null);
  assert.ok(plan.displaced.length > 0);
  for (const { id, from, to } of plan.displaced)
    assert.ok(id !== 'a' && from.rowId === to.rowId && from.xHp !== to.xHp);
  assert.equal(describeDrop(project, hand, plan).tone, 'shifts');
});

test('a full row says how much is missing, and nothing happens there', () => {
  const full = structuredClone(project);
  full.case.rows[0]!.capacityHp = 32;
  full.case.placements = full.case.placements.map(item => (item.instanceId === 'a' ? { ...item, rowId: 's' } : item));
  full.definitions[0]!.hp = 12;
  const hand = hold('a'),
    plan = planDrop(full, hand, row(4));
  assert.match(plan.error!, /needs 4 HP more/);
  assert.equal(putDown(full, hand, plan), full);
});

test('locked modules are not picked up and never slide', () => {
  const locked = {
    ...project,
    instances: project.instances.map(item => (item.id === 'b' ? { ...item, locked: true } : item)),
  };
  assert.deepEqual(heldInPlace(locked, ['a', 'b']), { reason: 'locked', id: 'b' });
  const plan = planDrop(locked, hold('d'), row(9));
  assert.ok(plan.displaced.every(({ id }) => id !== 'b'));
});

test('a new module exists only in the hand until it is put down', () => {
  const added = { id: 'new', definitionId: 'def-a', status: 'off-rack' as const, values: {} },
    hand: ModulesInHand = { ids: ['new'], leader: 'new', grip: null, added: [added], formation: null, turned: true };
  const shown = projectWithHand(project, hand),
    plan = planDrop(shown, hand, row(60)),
    next = putDown(project, hand, plan);
  assert.equal(project.instances.length, 4);
  const placed = next.instances.at(-1)!;
  assert.deepEqual([placed.id, placed.status, placed.rotationDeg, places(next).new], ['new', 'owned', 180, 'r60']);
});

test('what lights up is where it fits without moving anything', () => {
  const hand = hold('d'),
    fitting = fittingPlaces(project, hand);
  assert.ok(fitting.every(({ rowId, xHp }) => rowId === 's' || xHp >= 24));
  assert.deepEqual(stretchesOf(project, hand, fitting), [
    { rowId: 'r', xHp: 24, hp: 60 },
    { rowId: 's', xHp: 0, hp: 84 },
  ]);
});

test('modules from the desk move as a block, side by side in the order they were chosen', () => {
  const desk = {
    ...project,
    case: {
      ...project.case,
      placements: project.case.placements.filter(({ instanceId }) => instanceId === 'a' || instanceId === 'd'),
    },
    instances: project.instances.map(item =>
      item.id === 'b' || item.id === 'c' ? { ...item, status: 'off-rack' as const } : item,
    ),
  };
  const hand = { ...hold('b', 'c'), leader: 'c' },
    plan = planDrop(desk, hand, row(48, 's'));
  assert.equal(plan.error, null);
  const next = putDown(desk, hand, plan);
  assert.deepEqual(places(next), { a: 'r0', d: 'r24', b: 's40', c: 's48' });
  assert.deepEqual(next.case.rows, desk.case.rows);
  assert.ok(fittingPlaces(desk, hand).some(({ rowId, xHp }) => rowId === 'r' && xHp === 16));
});

test('a block can be made of modules from the rack and from the desk', () => {
  const desk = {
    ...project,
    case: { ...project.case, placements: project.case.placements.filter(({ instanceId }) => instanceId !== 'c') },
    instances: project.instances.map(item => (item.id === 'c' ? { ...item, status: 'off-rack' as const } : item)),
  };
  const hand = hold('b', 'c');
  assert.deepEqual(places(putDown(desk, hand, planDrop(desk, hand, row(8, 's')))), {
    a: 'r0',
    d: 'r24',
    b: 's8',
    c: 's16',
  });
});

/** `a` turned in the upper row, `b` 20 HP further and one row down, joined by a cable and with a value, a note and a lock of their own. */
const spread = () => {
  const spread = patched(cable('1', 'a.out1', 'b.in1'));
  spread.case.rows.push({ ...spread.case.rows[0]!, id: 's', label: 'Low' });
  spread.case.placements = spread.case.placements.map(item =>
    item.instanceId === 'b' ? { ...item, rowId: 's', xHp: 20 } : item,
  );
  spread.instances = spread.instances.map(item =>
    item.id === 'a'
      ? { ...item, rotationDeg: 180 as const, values: { level: 1 }, notes: 'mine' }
      : item.id === 'b'
        ? { ...item, locked: true }
        : item,
  );
  return spread;
};

test('copies are one block that keeps distances and turned state, but no cables or anything written on the originals', () => {
  const before = spread(),
    hand = copiesInHand(before, ['a', 'b'], 'a', null)!;
  const [a, b] = hand.ids;
  assert.deepEqual(
    [...offsetsInHand(projectWithHand(before, hand), hand)],
    [
      [a, { rows: 0, hp: 0 }],
      [b, { rows: 1, hp: 20 }],
    ],
  );
  const shown = projectWithHand(before, hand),
    plan = planDrop(shown, hand, row(40));
  assert.equal(plan.error, null);
  const next = putDown(before, hand, plan);
  assert.deepEqual([places(next)[a!], places(next)[b!], places(next).a, places(next).b], ['r40', 's60', 'r0', 's20']);
  assert.deepEqual(next.instances.slice(4), [
    { id: a, definitionId: 'def-a', status: 'owned', values: {}, rotationDeg: 180 },
    { id: b, definitionId: 'def-b', status: 'owned', values: {} },
  ]);
  assert.equal(next.patch, before.patch);
});

test('a block of copies never lands partly below the last row', () => {
  const before = spread(),
    hand = copiesInHand(before, ['a', 'b'], 'a', null)!,
    shown = projectWithHand(before, hand);
  const plan = planDrop(shown, hand, row(40, 's'));
  assert.match(plan.error!, /outside the available rack rows/);
  assert.equal(putDown(before, hand, plan), before);
  assert.ok(fittingPlaces(shown, hand).every(({ rowId }) => rowId === 'r'));
});

test('copies held by the lower one reach upwards, and not above the first row', () => {
  const before = spread(),
    hand = copiesInHand(before, ['a', 'b'], 'b', null)!,
    shown = projectWithHand(before, hand);
  assert.equal(planDrop(shown, hand, row(60, 's')).error, null);
  assert.match(planDrop(shown, hand, row(60)).error!, /outside the available rack rows/);
});

test('copies can be turned in the hand and put on the desk', () => {
  const before = spread(),
    hand = { ...copiesInHand(before, ['a', 'b'], 'a', null)!, turned: true },
    shown = projectWithHand(before, hand);
  const next = putDown(before, hand, planDrop(shown, hand, { on: 'desk' }));
  assert.deepEqual(
    next.instances.slice(4).map(({ status, rotationDeg }) => [status, rotationDeg]),
    [
      ['off-rack', 0],
      ['off-rack', 180],
    ],
  );
  assert.equal(next.case, before.case);
});

test('letting go of copies changes nothing, and putting them down is undone in one exact step', () => {
  const before = spread(),
    untouched = structuredClone(before),
    hand = copiesInHand(before, ['a', 'b'], 'a', null)!;
  const shown = projectWithHand(before, hand),
    plan = planDrop(shown, hand, row(40));
  // Escape only forgets the hand; nothing before the put-down has touched the project.
  assert.deepEqual(before, untouched);
  const next = putDown(before, hand, plan),
    past = pushUndoSnapshot([], before, 50);
  assert.deepEqual(past.at(-1), untouched);
  assert.deepEqual(recordUndoApplied(past, [], next), { past: [], future: [next] });
});

test('external gear is left out of a copy', () => {
  const before = spread();
  before.instances = before.instances.map(item => (item.id === 'a' ? { ...item, status: 'external' as const } : item));
  assert.deepEqual(
    copiesInHand(before, ['a', 'b'], 'a', { x: 1, y: 1 })!.added.map(({ definitionId }) => definitionId),
    ['def-b'],
  );
  assert.equal(copiesInHand(before, ['a'], 'a', null), null);
});
