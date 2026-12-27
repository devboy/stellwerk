import assert from 'node:assert/strict';
import { patched } from './testProject.ts';
import test from 'node:test';
import type { Definition, Project } from '../generated/contracts';
import {
  bundleChoicesAreComplete,
  bundleTargetMatches,
  bundleTargetProject,
  bundleUpdateRemovalImpacts,
  collidingDefinitionIds,
} from './bundleChoices.ts';

const definition = (id: string): Definition => ({
  id,
  manufacturer: 'Maker',
  model: id,
  variant: '',
  hp: 2,
  panelHeightMm: 128.5,
  ports: [],
  controls: [],
  sources: [],
});

test('bundle preview identifies ID collisions without silently choosing overwrite', () => {
  const collisions = collidingDefinitionIds(['existing', 'new'], [definition('existing')]);
  assert.deepEqual([...collisions], ['existing']);
  assert.equal(
    bundleChoicesAreComplete(
      ['existing', 'new'],
      [
        { definitionId: 'existing', mode: 'create', targetId: 'new-existing' },
        { definitionId: 'new', mode: 'create', targetId: 'new-new' },
      ],
    ),
    true,
  );
  assert.equal(bundleChoicesAreComplete(['existing'], [{ definitionId: 'existing', mode: 'update' }]), false);
  assert.equal(
    bundleChoicesAreComplete(['existing'], [{ definitionId: 'existing', mode: 'update', targetId: 'existing' }]),
    true,
  );
});

test('bundle choices reject missing and duplicated definition decisions', () => {
  assert.equal(bundleChoicesAreComplete(['a', 'b'], [{ definitionId: 'a', mode: 'create' }]), false);
  assert.equal(
    bundleChoicesAreComplete(
      ['a'],
      [
        { definitionId: 'a', mode: 'create', targetId: 'a-new' },
        { definitionId: 'a', mode: 'create', targetId: 'a-copy' },
      ],
    ),
    false,
  );
  assert.equal(bundleChoicesAreComplete(['a'], [{ definitionId: 'a', mode: 'create' }]), false);
});

test('bundle update warns when retaining a binding but removing either physical reference', () => {
  const target = definition('existing');
  target.controls = [
    { id: 'stageButton8', label: 'Stage 8', xMm: 10, yMm: 20, kind: 'button' },
    { id: 'alt', label: 'ALT', xMm: 3, yMm: 20, kind: 'button' },
    {
      id: 'cvType',
      label: 'CV Type',
      xMm: 10,
      yMm: 20,
      kind: 'button',
      physicalBinding: { actuatorControlId: 'stageButton8', modifierControlId: 'alt' },
    },
  ];
  const incoming = definition('incoming');
  incoming.controls = [target.controls.find(control => control.id === 'cvType')!];
  const project: Project = {
    ...patched(),
    definitions: [target],
    instances: [],
    patch: { connections: [], paths: [] },
  };
  assert.deepEqual(bundleUpdateRemovalImpacts(project, 'existing', incoming), {
    ports: [],
    controls: ['control cvType uses this physical binding'],
  });
});
test('bundle update previews removals affecting cables and control values', () => {
  const target = definition('existing');
  target.ports = [{ id: 'out', label: 'Output', xMm: 1, yMm: 1, direction: 'out' }];
  target.controls = [{ id: 'level', label: 'Level', xMm: 1, yMm: 2, kind: 'knob' }];
  const project: Project = {
    ...patched(),
    definitions: [target],
    instances: [{ id: 'instance-1', definitionId: 'existing', status: 'owned', values: { level: 7 } }],
    patch: {
      connections: [
        { id: 'cable-1', from: { instanceId: 'instance-1', portId: 'out' }, to: { instanceId: 'other', portId: 'in' } },
      ],
      paths: [],
    },
  };
  assert.deepEqual(bundleUpdateRemovalImpacts(project, 'existing', definition('incoming')), {
    ports: ['cable cable-1 (instance instance-1)'],
    controls: ['instance instance-1'],
  });
});

test('bundle apply reconciliation recognizes canonical asset paths after a lost response', () => {
  const current: Project = {
    ...patched(),
    definitions: [],
    instances: [],
    patch: { connections: [], paths: [] },
  };
  const incoming = definition('source');
  incoming.panelAsset = { path: '', source: { url: 'https://maker.example/panel', label: 'Panel' } };
  const choice = { definitionId: 'source', mode: 'create' as const, targetId: 'new-module' };
  const attempted = bundleTargetProject(current, [{ definition: incoming }], [choice]);
  const returned = {
    ...attempted,
    definitions: attempted.definitions.map(item => ({
      ...item,
      panelAsset: item.panelAsset ? { ...item.panelAsset, path: 'panels/local-canonical.png' } : undefined,
    })),
  };
  assert.equal(bundleTargetMatches(returned, attempted, ['new-module']), true);
  assert.equal(
    bundleTargetMatches({ ...returned, name: 'Another concurrent project' }, attempted, ['new-module']),
    false,
  );
});

test('bundle update can explicitly target any existing definition ID', () => {
  const existing = definition('existing');
  const project: Project = {
    ...patched(),
    definitions: [existing],
    instances: [],
    patch: { connections: [], paths: [] },
  };
  const incoming = definition('different-source-id');
  const target = bundleTargetProject(
    project,
    [{ definition: incoming }],
    [{ definitionId: incoming.id, mode: 'update', targetId: existing.id }],
  );
  assert.deepEqual(
    target.definitions.map(item => item.id),
    ['existing'],
  );
  assert.equal(target.definitions[0].model, incoming.model);
});
