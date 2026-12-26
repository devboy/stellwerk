import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition, Instance, Project, Row } from '../generated/contracts';
import { groupPlacement } from '../model/placement.ts';
import { panelPoint } from '../hardware/panelPoint.ts';

const rows: Row[] = [0, 1, 2].map(index => ({
  id: `row-${index}`,
  bankId: 'bank',
  label: `Row ${index}`,
  capacityHp: 12,
  pitchMm: 30,
  offsetMm: index * 30,
}));

const definition = (id: string): Definition => ({
  id,
  manufacturer: 'Maker',
  model: id.toUpperCase(),
  variant: '',
  hp: 2,
  panelHeightMm: 20,
  ports: [],
  controls: [],
  sources: [],
});

const instance = (id: string, rotationDeg?: 0 | 180, locked = false): Instance => ({
  id,
  definitionId: id,
  status: 'owned',
  values: {},
  rotationDeg,
  locked,
});

function project(): Project {
  return {
    version: 1,
    name: 'test',
    definitions: ['a', 'b', 'c'].map(definition),
    instances: ['a', 'b', 'c'].map(id => instance(id)),
    case: {
      name: 'case',
      banks: [{ id: 'bank', label: 'Bank', tiltDeg: 0, xMm: 0, yMm: 0, zMm: 0, wallDepthMm: 0 }],
      rows,
      placements: [
        { instanceId: 'a', rowId: 'row-0', xHp: 2 },
        { instanceId: 'b', rowId: 'row-1', xHp: 4 },
        { instanceId: 'c', rowId: 'row-1', xHp: 8 },
      ],
      sourceNotes: [],
      geometryConfidence: '',
    },
    patch: {
      connections: [
        { id: 'ab', from: { instanceId: 'a', portId: 'out' }, to: { instanceId: 'b', portId: 'in' } },
        { id: 'bc', from: { instanceId: 'b', portId: 'out' }, to: { instanceId: 'c', portId: 'in' } },
      ],
      paths: [
        { id: 'path-a', label: 'A', annotation: '', color: '#f00', connectionIds: ['ab'] },
        { id: 'path-b', label: 'B', annotation: '', color: '#0f0', connectionIds: ['ab', 'bc'] },
      ],
    },
  };
}

test('group placement preserves row and signed HP offsets and checks collisions simultaneously', () => {
  const value = project();
  const moved = groupPlacement(value, new Set(['a', 'b']), 'a', 'row-0', 1);
  assert.equal(moved.error, null);
  assert.deepEqual(moved.placements, [
    { instanceId: 'a', rowId: 'row-0', xHp: 1 },
    { instanceId: 'b', rowId: 'row-1', xHp: 3 },
  ]);

  const collision = groupPlacement(value, new Set(['a', 'b']), 'a', 'row-1', 7);
  assert.match(collision.error ?? '', /overlaps C/);
  assert.deepEqual(collision.placements, [
    { instanceId: 'a', rowId: 'row-1', xHp: 7 },
    { instanceId: 'b', rowId: 'row-2', xHp: 9 },
  ]);
});

test('locked placements permit no-op proposals but reject moves; panel points rotate around panel center', () => {
  const value = project();
  value.instances[0].locked = true;
  const noOp = groupPlacement(value, new Set(['a']), 'a', 'row-0', 2);
  assert.equal(noOp.error, null);
  const moved = groupPlacement(value, new Set(['a']), 'a', 'row-0', 3);
  assert.match(moved.error ?? '', /locked/);

  assert.deepEqual(panelPoint(instance('a', 180), definition('a'), { xMm: 1, yMm: 2 }), {
    xMm: 2 * 5.08 - 1,
    yMm: 20 - 2,
  });
  const upright = { xMm: 1, yMm: 2 };
  assert.equal(panelPoint(instance('a'), definition('a'), upright), upright);
});
