import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import type { ModulesInHand } from '../model/moduleInHand.ts';
import { patched } from '../model/testProject.ts';
import { nextFitting, nudged } from './handMoves.ts';

const one = patched(),
  top = one.case.rows[0]!;
const project: Project = {
  ...one,
  case: { ...one.case, rows: [top, { ...top, id: 'low', label: 'Low', capacityHp: 20 }] },
};
const modules: ModulesInHand = { ids: ['b'], leader: 'b', grip: null, added: [], formation: null, turned: false };
const at = (rowId: string, xHp: number) => ({ on: 'row' as const, rowId, xHp });

test('the first move without an aim goes to where the module is', () => {
  assert.deepEqual(nudged(project, modules, { on: 'nowhere' }, [], 1, 0), { rowId: 'r', xHp: 8, hp: 8 });
});

test('modules in hand move by HP and rows and stay inside the case', () => {
  assert.deepEqual(nudged(project, modules, at('r', 8), [], 1, 0), { rowId: 'r', xHp: 9, hp: 8 });
  assert.deepEqual(nudged(project, modules, at('r', 76), [], 1, 0), { rowId: 'r', xHp: 76, hp: 8 });
  assert.deepEqual(nudged(project, modules, at('r', 40), [], 0, 1), { rowId: 'low', xHp: 12, hp: 8 });
  assert.deepEqual(nudged(project, modules, at('r', 0), [], -1, -1), { rowId: 'r', xHp: 0, hp: 8 });
});

test('the next free place takes a gap as one and goes round', () => {
  const places = [30, 31, 32, 50].map(xHp => ({ instanceId: 'b', rowId: 'r', xHp }));
  assert.equal(nextFitting(places, { on: 'nowhere' }, 1)?.xHp, 30);
  assert.equal(nextFitting(places, at('r', 31), 1)?.xHp, 50);
  assert.equal(nextFitting(places, at('r', 50), 1)?.xHp, 30);
  assert.equal(nextFitting(places, at('r', 30), -1)?.xHp, 50);
  assert.equal(nextFitting([], at('r', 0), 1), null);
});
