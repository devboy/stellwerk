import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition, Instance, Project, Row } from '../generated/contracts';
import { planPlacement } from './placementPlan.ts';

const rows: Row[] = [{ id: 'r', bankId: 'b', label: 'Row', capacityHp: 12, pitchMm: 30, offsetMm: 0 }];
function fixture(widths: number[], starts: number[], locked: number[] = []): Project {
  const definitions: Definition[] = widths.map((hp, i) => ({
    id: `d${i}`,
    manufacturer: 'M',
    model: `M${i}`,
    variant: '',
    hp,
    panelHeightMm: 20,
    ports: [],
    controls: [],
    sources: [],
  }));
  const instances: Instance[] = definitions.map((definition, i) => ({
    id: `i${i}`,
    definitionId: definition.id,
    status: 'owned',
    values: {},
    locked: locked.includes(i),
  }));
  return {
    version: 1,
    name: 'test',
    definitions,
    instances,
    case: {
      name: 'case',
      banks: [{ id: 'b', label: 'Bank', tiltDeg: 0, xMm: 0, yMm: 0, zMm: 0, wallDepthMm: 0 }],
      rows: rows.map(row => ({ ...row })),
      placements: starts.map((xHp, i) => ({ instanceId: `i${i}`, rowId: 'r', xHp })),
      sourceNotes: [],
      geometryConfidence: '',
    },
    patch: { connections: [], paths: [] },
  };
}

test('unequal-width insertion supports before/after reorders and snaps inward at row end', () => {
  const project = fixture([4, 2, 6], [0, 4, 6]);
  project.case.rows[0].capacityHp = 12;
  const afterLast = planPlacement(project, new Set(), 'i0', 'r', 8);
  assert.equal(afterLast.error, null);
  assert.deepEqual(afterLast.placements, [
    { instanceId: 'i0', rowId: 'r', xHp: 8 },
    { instanceId: 'i1', rowId: 'r', xHp: 0 },
    { instanceId: 'i2', rowId: 'r', xHp: 2 },
  ]);
  const nearEnd = planPlacement(project, new Set(), 'i0', 'r', 10);
  assert.equal(nearEnd.error, null);
  assert.deepEqual(nearEnd.placements, afterLast.placements);
  const between = planPlacement(project, new Set(), 'i0', 'r', 2);
  assert.equal(between.error, null);
  assert.deepEqual(between.placements, [
    { instanceId: 'i0', rowId: 'r', xHp: 2 },
    { instanceId: 'i1', rowId: 'r', xHp: 0 },
  ]);
});

test('insert shifts only the affected neighbors', () => {
  const project = fixture([2, 2, 2], [0, 2, 4]);
  const insert = planPlacement(project, new Set(), 'i0', 'r', 3);
  assert.equal(insert.error, null);
  assert.deepEqual(insert.placements, [
    { instanceId: 'i0', rowId: 'r', xHp: 3 },
    { instanceId: 'i1', rowId: 'r', xHp: 1 },
    { instanceId: 'i2', rowId: 'r', xHp: 5 },
  ]);
  assert.deepEqual(insert.displacedIds, ['i1', 'i2']);
});

test('full row permits unequal-width reorder using source vacancy and is deterministic', () => {
  const project = fixture([2, 4, 2, 4], [0, 2, 6, 8]);
  const first = planPlacement(project, new Set(), 'i0', 'r', 6);
  const repeated = planPlacement(project, new Set(), 'i0', 'r', 6);
  assert.deepEqual(first, repeated);
  assert.equal(first.error, null);
  assert.deepEqual(first.placements, [
    { instanceId: 'i0', rowId: 'r', xHp: 6 },
    { instanceId: 'i1', rowId: 'r', xHp: 0 },
    { instanceId: 'i2', rowId: 'r', xHp: 4 },
  ]);
});

test('locked neighbors and insufficient space reject atomically', () => {
  const lockedProject = fixture([2, 2, 2], [0, 2, 4], [1]);
  lockedProject.case.rows[0].capacityHp = 6;
  const locked = planPlacement(lockedProject, new Set(), 'i0', 'r', 3);
  assert.match(locked.error ?? '', /No legal insertion fits/);
  assert.deepEqual(locked.placements, []);
  assert.deepEqual(locked.displacedIds, []);
  const nearEdge = planPlacement(fixture([4, 4, 4], [0, 4, 8]), new Set(), 'i0', 'r', 10);
  assert.equal(nearEdge.error, null);
  assert.equal(nearEdge.placements[0].xHp, 8);
});

test('a selected module can pass a locked module without moving it or crossing it', () => {
  const project = fixture([4, 4, 4], [0, 4, 8], [1]);
  project.case.rows[0].capacityHp = 16;
  const plan = planPlacement(project, new Set(), 'i0', 'r', 12);
  assert.equal(plan.error, null);
  assert.deepEqual(plan.placements, [{ instanceId: 'i0', rowId: 'r', xHp: 12 }]);
  assert.deepEqual(plan.displacedIds, []);
});

test('cross-row groups preserve row offsets and vacate all selected source spans', () => {
  const project = fixture([2, 2, 2], [0, 2, 4]);
  project.case.rows.push({ id: 'r2', bankId: 'b', label: 'Second row', capacityHp: 12, pitchMm: 30, offsetMm: 30 });
  project.case.placements[1].rowId = 'r2';
  project.case.placements[1].xHp = 2;
  project.case.placements[2].rowId = 'r2';
  project.case.placements[2].xHp = 4;
  const plan = planPlacement(project, new Set(['i1']), 'i0', 'r', 2);
  assert.equal(plan.error, null);
  assert.deepEqual(plan.placements, [
    { instanceId: 'i1', rowId: 'r2', xHp: 4 },
    { instanceId: 'i0', rowId: 'r', xHp: 2 },
    { instanceId: 'i2', rowId: 'r2', xHp: 6 },
  ]);
  assert.deepEqual(plan.displacedIds, ['i2']);
});

test('unchanged exact placement is an empty no-op', () => {
  const plan = planPlacement(fixture([2], [0]), new Set(), 'i0', 'r', 0);
  assert.deepEqual(plan, { placements: [], error: null, displacedIds: [] });
});
