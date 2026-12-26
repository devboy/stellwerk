import assert from 'node:assert/strict';
import test from 'node:test';
import type { Case } from '../generated/contracts';
import { LAKE_BUILT } from '../model/libraryCases.ts';
import {
  geometryDraftIsDirty,
  geometryProblem,
  reconcileGeometryDraft,
  retainGeometryConflicts,
  withFreshGeometryPlacements,
} from './formDraft.ts';

const base: Case = {
  name: 'Case',
  banks: [{ id: 'b1', label: 'Bank', tiltDeg: 0, xMm: 0, yMm: 0, zMm: 0, wallDepthMm: 80 }],
  rows: [{ id: 'r1', bankId: 'b1', label: 'Row', capacityHp: 12, pitchMm: 5, offsetMm: 0 }],
  placements: [{ instanceId: 'i1', rowId: 'r1', xHp: 0 }],
  sourceNotes: ['source'],
  geometryConfidence: 'estimated',
};

test('unchanged cloned shape is clean and adopts fresh placement-only changes', () => {
  const latest = structuredClone(base);
  latest.placements.push({ instanceId: 'i2', rowId: 'r1', xHp: 3 });
  assert.equal(geometryDraftIsDirty(base, structuredClone(base)), false);
  const authored = structuredClone(base);
  authored.name = 'Edited case';
  assert.equal(geometryDraftIsDirty(base, authored), true);
  const result = reconcileGeometryDraft(base, structuredClone(base), latest);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(
    withFreshGeometryPlacements({ ...latest, ...result.draft, placements: latest.placements }, latest).placements,
    latest.placements,
  );
});

test('independent authored fields merge and same-field external changes conflict', () => {
  const local = structuredClone(base);
  local.name = 'My case';
  const latest = structuredClone(base);
  latest.banks[0]!.tiltDeg = 12;
  const merged = reconcileGeometryDraft(base, local, latest);
  assert.equal(merged.draft.name, 'My case');
  assert.equal(merged.draft.banks[0]!.tiltDeg, 12);
  assert.deepEqual(merged.conflicts, []);

  const concurrent = structuredClone(latest);
  concurrent.name = 'Server case';
  const conflict = reconcileGeometryDraft(base, local, concurrent);
  assert.deepEqual(
    conflict.conflicts.map(item => item.path),
    ['name'],
  );
  assert.equal(conflict.draft.name, 'My case');
});

test('unresolved geometry conflicts survive later unrelated source updates', () => {
  const local = structuredClone(base);
  local.name = 'My case';
  const latest = structuredClone(base);
  latest.name = 'Server case';
  const first = reconcileGeometryDraft(base, local, latest);
  const updated = structuredClone(latest);
  updated.banks[0]!.wallDepthMm = 90;
  const next = reconcileGeometryDraft(latest, first.draft as Case, updated);
  assert.deepEqual(next.conflicts, []);
  assert.deepEqual(
    retainGeometryConflicts(first.conflicts, next.conflicts).map(item => item.path),
    ['name'],
  );
});

test('retaining a draft after review rebases it so the next edit is measured against latest', () => {
  const local = structuredClone(base);
  local.name = 'My case';
  const latest = structuredClone(base);
  latest.name = 'Server case';
  const reviewed = reconcileGeometryDraft(base, local, latest);
  const retained = { ...latest, ...reviewed.draft, placements: latest.placements };
  assert.equal(geometryDraftIsDirty(latest, retained), true);
  const afterAnotherServerEdit = structuredClone(latest);
  afterAnotherServerEdit.banks[0]!.wallDepthMm = 90;
  const rebased = reconcileGeometryDraft(latest, retained, afterAnotherServerEdit);
  assert.deepEqual(rebased.conflicts, []);
  assert.equal(rebased.draft.name, 'My case');
  assert.equal(rebased.draft.banks[0]!.wallDepthMm, 90);
});

test('a measured case cannot be saved without an upright row for 3U', () => {
  const shallow: Case = {
    ...LAKE_BUILT,
    rows: LAKE_BUILT.rows.map(row =>
      LAKE_BUILT.banks.find(bank => bank.id === row.bankId)!.tiltDeg < 45 ? { ...row, format: '1u-intellijel' } : row,
    ),
  };
  assert.equal(geometryProblem(LAKE_BUILT), null);
  assert.equal(geometryProblem(shallow), 'Keep at least one upright row for 3U modules.');
});
