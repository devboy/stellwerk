import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition, Instance, Project } from '../generated/contracts';
import {
  addOffRackInstance,
  annotateCable,
  canRotateInstance,
  lockModules,
  noteModule,
  parkModules,
  recolorCables,
  removeCables,
  removeModule,
  rotateModule,
  setControlValue,
} from './commands.ts';
import { getSceneModules } from './projectIndex.ts';
import { groupPlacement } from './placement.ts';
import { assignTag, changeTag, removeTag } from './tags.ts';
import { cable, patched } from './testProject.ts';

const definition = (id: string, model = id): Definition => ({
  id,
  manufacturer: 'Maker',
  model,
  variant: '',
  hp: 2,
  panelHeightMm: 20,
  ports: [
    { id: 'out', label: 'Output', xMm: 2, yMm: 3, direction: 'out' },
    { id: 'in', label: 'Input', xMm: 1, yMm: 4, direction: 'in' },
  ],
  controls: [],
  sources: [],
});

const instance = (
  id: string,
  definitionId: string,
  status: Instance['status'],
  extra: Partial<Instance> = {},
): Instance => ({
  id,
  definitionId,
  status,
  values: {},
  ...extra,
});

function fixture(): Project {
  return {
    version: 1,
    name: 'Bench',
    definitions: [definition('installed', 'Installed module'), definition('new', 'New definition')],
    instances: [
      instance('installed-instance', 'installed', 'owned', { values: { level: 0.5 }, settings: { mode: 'stereo' } }),
      instance('other-instance', 'new', 'off-rack'),
    ],
    case: {
      name: 'Case',
      banks: [{ id: 'bank', label: 'Bank', tiltDeg: 0, xMm: 0, yMm: 0, zMm: 0, wallDepthMm: 0 }],
      rows: [{ id: 'row', bankId: 'bank', label: 'Row', capacityHp: 12, pitchMm: 30, offsetMm: 0 }],
      placements: [{ instanceId: 'installed-instance', rowId: 'row', xHp: 0 }],
      sourceNotes: [],
      geometryConfidence: 'nominal',
    },
    patch: {
      connections: [
        {
          id: 'cable',
          from: { instanceId: 'installed-instance', portId: 'out' },
          to: { instanceId: 'other-instance', portId: 'in' },
        },
      ],
      paths: [{ id: 'path', label: 'Path', annotation: '', color: '#fff', connectionIds: ['cable'] }],
    },
  };
}

test('Add to bench creates a discoverable unplaced instance without changing existing project state', () => {
  const before = fixture();
  const added = addOffRackInstance(before, 'new', 'new-instance');
  assert.notEqual(added, before);
  assert.deepEqual(added.instances.slice(0, 2), before.instances);
  assert.deepEqual(added.instances[2], { id: 'new-instance', definitionId: 'new', status: 'off-rack', values: {} });
  assert.deepEqual(added.case.placements, before.case.placements);
  assert.deepEqual(added.patch, before.patch);
  assert.equal(
    getSceneModules(added).some(item => item.instance.id === 'new-instance' && item.definition.id === 'new'),
    true,
  );

  const placeable = groupPlacement(added, new Set(), 'new-instance', 'row', 4);
  assert.equal(placeable.error, null);
  assert.deepEqual(placeable.placements, [{ instanceId: 'new-instance', rowId: 'row', xHp: 4 }]);
});

test('Add to bench refuses duplicate instance IDs and absent definitions without changing the project', () => {
  const project = fixture();
  assert.equal(addOffRackInstance(project, 'new', 'installed-instance'), project);
  assert.equal(addOffRackInstance(project, 'new', 'installed'), project);
  assert.equal(addOffRackInstance(project, 'missing', 'new-instance'), project);
});

test('rotation capability permits only unlocked owned or off-rack instances', () => {
  const project = fixture();
  for (const status of ['owned', 'off-rack'] as const) {
    const id = `rotatable-${status}`;
    const withInstance = {
      ...project,
      instances: [...project.instances, instance(id, 'installed', status, { rotationDeg: 0 })],
    };
    assert.equal(canRotateInstance(withInstance.instances.at(-1)), true);
    const rotated = rotateModule(withInstance, id);
    assert.equal(rotated.instances.find(item => item.id === id)?.rotationDeg, 180);
    assert.equal(rotateModule(rotated, id).instances.find(item => item.id === id)?.rotationDeg, 0);
  }
  for (const status of ['planned', 'external', 'source-only'] as const) {
    const id = `not-rotatable-${status}`;
    const withInstance = { ...project, instances: [...project.instances, instance(id, 'installed', status)] };
    assert.equal(canRotateInstance(withInstance.instances.at(-1)), false);
    assert.equal(rotateModule(withInstance, id), withInstance);
  }
  const locked = instance('locked', 'installed', 'owned', { locked: true });
  assert.equal(canRotateInstance(locked), false);
});

test('a command that changes nothing gives back the same project, so nothing is saved', () => {
  const project = patched({ ...cable('1', 'a.out1', 'b.in1'), annotation: 'slow' }),
    noted = setControlValue(noteModule(project, 'a', 'loud'), 'a', 'level', 1);
  const onDesk = parkModules(noted, ['a']);
  const unchanged: [string, Project, Project][] = [
    ['removed cable', project, removeCables(project, ['gone'])],
    ['color', project, recolorCables(project, ['1'], project.patch.connections[0]!.color!)],
    ['cable note', project, annotateCable(project, '1', 'slow')],
    ['module note', noted, noteModule(noted, 'a', 'loud')],
    ['no note', project, noteModule(project, 'a', '')],
    ['setting', noted, setControlValue(noted, 'a', 'level', 1)],
    ['no setting', project, setControlValue(project, 'a', 'level', undefined)],
    ['lock', project, lockModules(project, ['a', 'b'], false)],
    ['desk', onDesk, parkModules(onDesk, ['a'])],
    ['module', project, removeModule(project, 'gone')],
    ['tag', project, changeTag(project, 'audio', { label: 'Audio' })],
    ['tagged cable', project, assignTag(project, 'audio', ['1'], true)],
    ['removed tag', project, removeTag(project, 'gone')],
  ];
  for (const [name, before, after] of unchanged) assert.equal(after, before, name);
  const twice = removeCables(project, ['1']);
  assert.equal(removeCables(twice, ['1']), twice);
});

test('several cables are coloured or removed in one change, and their tags let go of them', () => {
  const project = patched(cable('1', 'a.out1', 'b.in1'), cable('2', 'a.out2', 'c.in1'), cable('3', 'b.out1', 'd.in1'));
  assert.deepEqual(
    recolorCables(project, ['1', '3'], '#000000').patch.connections.map(({ color }) => color),
    ['#000000', '#83bbff', '#000000'],
  );
  assert.equal(recolorCables(project, ['1', '2'], '#83bbff'), project);
  const removed = removeCables(project, ['1', '2']);
  assert.deepEqual(
    removed.patch.connections.map(({ id }) => id),
    ['3'],
  );
  assert.deepEqual(removed.patch.paths[0]!.connectionIds, []);
  assert.equal(removeCables(removed, ['1', '2']), removed);
});
