import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { moduleRights } from './moduleRights.ts';

const project = {
  definitions: [],
  instances: [
    { id: 'in', definitionId: 'm', status: 'owned' },
    { id: 'planned', definitionId: 'm', status: 'planned' },
    { id: 'lying', definitionId: 'm', status: 'off-rack' },
    { id: 'held', definitionId: 'm', status: 'owned', locked: true },
  ],
  case: {
    rows: [],
    banks: [],
    placements: ['in', 'planned', 'held'].map(instanceId => ({ instanceId, rowId: 'r', xHp: 0 })),
  },
  patch: { connections: [], paths: [] },
} as unknown as Project;

test('a module in the rack may go to the desk or be removed, one that lies on the desk only be removed', () => {
  assert.deepEqual(moduleRights(project, ['in'], false), { park: true, remove: true, held: null });
  assert.deepEqual(moduleRights(project, ['lying'], false), { park: false, remove: true, held: null });
  // Only an owned one can lie on the desk; a planned one is removed from where it is.
  assert.deepEqual(moduleRights(project, ['planned'], false), { park: false, remove: true, held: null });
  assert.equal(moduleRights(project, ['in', 'lying'], false).park, false);
});

test('a lock holds them where they are, that of the rack before their own', () => {
  assert.equal(moduleRights(project, ['in', 'held'], false).held, 'modules');
  assert.equal(moduleRights(project, ['held'], true).held, 'rack');
  assert.equal(moduleRights(project, ['in'], true).held, 'rack');
});
