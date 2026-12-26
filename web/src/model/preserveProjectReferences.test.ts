import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts';
import { preserveProjectReferences } from './preserveProjectReferences.ts';

const project: Project = {
  version: 1,
  name: 'Rack',
  definitions: [
    {
      id: 'd1',
      manufacturer: 'M',
      model: 'One',
      variant: '',
      hp: 4,
      panelHeightMm: 128,
      ports: [{ id: 'p1', label: 'In', xMm: 2, yMm: 3, direction: 'in' }],
      controls: [],
      sources: [],
    },
    {
      id: 'd2',
      manufacturer: 'M',
      model: 'Two',
      variant: '',
      hp: 2,
      panelHeightMm: 128,
      ports: [],
      controls: [],
      sources: [],
    },
  ],
  instances: [
    { id: 'i1', definitionId: 'd1', status: 'owned', values: {} },
    { id: 'i2', definitionId: 'd2', status: 'owned', values: {} },
  ],
  case: {
    name: 'Case',
    banks: [{ id: 'b1', label: 'Bank', tiltDeg: 0, xMm: 0, yMm: 0, zMm: 0, wallDepthMm: 0 }],
    rows: [{ id: 'r1', bankId: 'b1', label: 'Row', capacityHp: 12, pitchMm: 5, offsetMm: 0 }],
    placements: [{ instanceId: 'i1', rowId: 'r1', xHp: 0 }],
    sourceNotes: [],
    geometryConfidence: 'measured',
  },
  patch: {
    connections: [
      { id: 'c1', from: { instanceId: 'i1', portId: 'p1' }, to: { instanceId: 'i2', portId: 'p2' }, color: '#fff' },
      { id: 'c2', from: { instanceId: 'i2', portId: 'p2' }, to: { instanceId: 'i1', portId: 'p1' } },
    ],
    paths: [{ id: 'path', label: 'Path', annotation: '', color: '#fff', connectionIds: ['c1', 'c2'] }],
  },
};

test('reuses the complete project when the server returns equal values', () => {
  const response = preserveProjectReferences(project, { project: structuredClone(project), warnings: [] });
  assert.equal(response.project, project);
  assert.equal(response.project.definitions, project.definitions);
  assert.equal(response.project.instances, project.instances);
  assert.equal(response.project.case, project.case);
  assert.equal(response.project.patch, project.patch);
});

test('preserves unchanged keyed values while using every normalized server value', () => {
  const returned = structuredClone(project);
  returned.name = 'Normalized rack';
  returned.definitions[0]!.description = 'Normalized definition';
  returned.definitions[0]!.ports[0]!.label = 'Normalized input';
  returned.instances[0]!.status = 'planned';
  returned.case.rows[0]!.label = 'Normalized row';
  returned.patch.connections[0]!.color = '#000';
  returned.patch.paths[0]!.label = 'Normalized path';
  const response = { project: returned, warnings: ['normalized'] };

  const result = preserveProjectReferences(project, response);

  assert.notEqual(result.project, project);
  assert.equal(result.project.name, 'Normalized rack');
  assert.equal(result.project.definitions[0]!.description, 'Normalized definition');
  assert.equal(result.project.definitions[0]!.ports[0]!.label, 'Normalized input');
  assert.equal(result.project.definitions[0]!.ports[0]!.id, project.definitions[0]!.ports[0]!.id);
  assert.equal(result.project.definitions[1], project.definitions[1]);
  assert.notEqual(result.project.definitions[0], project.definitions[0]);
  assert.equal(result.project.instances[0]!.status, 'planned');
  assert.equal(result.project.instances[1], project.instances[1]);
  assert.equal(result.project.case.banks, project.case.banks);
  assert.notEqual(result.project.case.rows, project.case.rows);
  assert.equal(result.project.case.rows[0]!.label, 'Normalized row');
  assert.equal(result.project.case.placements, project.case.placements);
  assert.notEqual(result.project.patch.connections[0], project.patch.connections[0]);
  assert.equal(result.project.patch.connections[0]!.color, '#000');
  assert.equal(result.project.patch.connections[0]!.from, project.patch.connections[0]!.from);
  assert.equal(result.project.patch.connections[1], project.patch.connections[1]);
  assert.notEqual(result.project.patch.paths[0], project.patch.paths[0]);
  assert.equal(result.project.patch.paths[0]!.connectionIds, project.patch.paths[0]!.connectionIds);
  assert.deepEqual(result.warnings, ['normalized']);
});

test('a field nobody has heard of is neither lost nor taken for unchanged', () => {
  type Extended = Project & { case: { latch?: { turns: number } } };
  const before: Extended = structuredClone(project);
  before.case.latch = { turns: 1 };
  const after = structuredClone(before);
  after.case.latch!.turns = 2;
  const result = preserveProjectReferences<{ project: Extended }>(before, { project: after }).project;
  assert.equal(result.case.latch!.turns, 2);
  assert.equal(result.case.rows, before.case.rows);
  assert.notEqual(result.case, before.case);
  assert.equal(
    preserveProjectReferences<{ project: Extended }>(before, { project: structuredClone(before) }).project,
    before,
  );
});
