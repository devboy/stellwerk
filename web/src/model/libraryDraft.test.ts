import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition, Project } from '../generated/contracts';
import {
  anchorIdsAreUnique,
  blankLibraryDefinition,
  controlDisplayLabel,
  controlWithKind,
  csvMetadataDraft,
  duplicateDefinition,
  hasPanelAssetProvenance,
  mergeCSVMetadata,
  panelAssetSourceIsValid,
  physicalType,
  removalImpact,
} from './libraryDraft.ts';

const definition = (patch: Partial<Definition> = {}): Definition => ({
  id: 'maker/module',
  manufacturer: 'Maker',
  model: 'Module',
  variant: 'A',
  hp: 4,
  panelHeightMm: 128.5,
  ports: [{ id: 'shared', label: 'Input', xMm: 2.2, yMm: 3.4, direction: 'in' }],
  controls: [{ id: 'shared', label: 'Level', xMm: 3.2, yMm: 4.4, kind: 'knob', options: ['a', 'b'] }],
  sources: [{ url: 'https://example.test', label: 'source' }],
  ...patch,
});
const module = {
  moduleId: '42',
  vendorId: '9',
  manufacturer: 'Maker updated',
  model: 'New name',
  hp: 5,
  depthMm: null,
  current5v: 80,
  currentPlus: null,
  currentMin: 20,
  isPassive: null,
  occurrences: 2,
  sourceRows: [3, 7],
};

test('unknown panel provenance is valid only when every source field is empty', () => {
  const unknown = { url: '', label: '' };
  assert.equal(panelAssetSourceIsValid(unknown), true);
  assert.equal(hasPanelAssetProvenance(unknown), false);
  assert.equal(panelAssetSourceIsValid({ url: '', label: 'Copyright notice' }), false);
  assert.equal(panelAssetSourceIsValid({ url: 'javascript:alert(1)', label: 'Unsafe source' }), false);
  assert.equal(
    panelAssetSourceIsValid({ url: 'https://maker.example/panel', label: 'Official panel', license: 'CC BY 4.0' }),
    true,
  );
  assert.equal(
    panelAssetSourceIsValid({ url: 'https://maker.example/panel?token=secret', label: 'Unsafe query' }),
    false,
  );
});

test('new definition starts with only a new ID and visibly unreviewed defaults', () => {
  const draft = blankLibraryDefinition('new-id', 'Maker', 'Model');
  assert.equal(draft.id, 'new-id');
  assert.equal(draft.panelHeightMm, 128.5);
  assert.equal(draft.annotationStatus, 'Unreviewed draft');
  assert.deepEqual(draft.ports, []);
  assert.deepEqual(draft.controls, []);
});

test('duplicate gives a new definition ID and preserves nested stable IDs and options', () => {
  const source = definition();
  const copy = duplicateDefinition(source, 'copy-id');
  assert.equal(copy.id, 'copy-id');
  assert.equal(copy.ports[0].id, source.ports[0].id);
  assert.equal(copy.controls[0].id, source.controls[0].id);
  assert.deepEqual(copy.controls[0].options, ['a', 'b']);
  copy.controls[0].options?.push('c');
  assert.deepEqual(source.controls[0].options, ['a', 'b']);
});

test('duplicate preserves explicit control physical type and numeric selector metadata', () => {
  const source = definition({
    controls: [
      {
        id: 'switch1',
        label: 'Switch',
        xMm: 1,
        yMm: 2,
        kind: 'switch',
        physicalType: 'rotary-selector',
        min: 1,
        max: 4,
        step: 1,
      },
    ],
  });
  const copy = duplicateDefinition(source, 'copy-id');
  assert.equal(copy.id, 'copy-id');
  assert.equal(copy.controls[0].id, source.controls[0].id);
  assert.equal(copy.controls[0].physicalType, 'rotary-selector');
  assert.equal(copy.controls[0].min, 1);
  assert.equal(copy.controls[0].max, 4);
  assert.equal(copy.controls[0].step, 1);
});

test('port and control identifiers are validated in separate namespaces', () => {
  assert.equal(
    anchorIdsAreUnique(
      [{ id: 'same' } as Definition['ports'][number]],
      [{ id: 'same' } as Definition['controls'][number]],
    ),
    true,
  );
  assert.equal(anchorIdsAreUnique([{ id: 'same' }, { id: 'same' }] as Definition['ports'], []), false);
  assert.equal(anchorIdsAreUnique([], [{ id: 'same' }, { id: 'same' }] as Definition['controls']), false);
});

test('absent physical type remains legacy jack and explicit contact is retained', () => {
  const port = definition().ports[0];
  assert.equal(physicalType(port), 'jack');
  assert.equal(physicalType({ ...port, physicalType: 'contact' } as Definition['ports'][number]), 'contact');
});

test('control descriptors survive compatible edits and clear only on incompatible explicit kind change', () => {
  const touch = {
    id: 'button',
    label: 'Button',
    xMm: 1,
    yMm: 2,
    kind: 'button' as const,
    physicalType: 'touchpad' as const,
  };
  const sameKind = controlWithKind(
    { ...touch, min: 0, max: 1, step: 0.25, options: ['low', 'high'], default: 0.25 },
    'button',
  );
  assert.deepEqual(sameKind, { ...touch, min: 0, max: 1, step: 0.25, options: ['low', 'high'], default: 0.25 });
  const changedToSwitch = controlWithKind(touch, 'switch');
  assert.equal(changedToSwitch.physicalType, undefined);
  assert.equal(changedToSwitch.id, touch.id);
  assert.equal(changedToSwitch.label, touch.label);
  const rotary = {
    id: 'switch',
    label: 'Switch',
    xMm: 1,
    yMm: 2,
    kind: 'switch' as const,
    physicalType: 'rotary-selector' as const,
    min: 1,
    max: 4,
    step: 1,
  };
  assert.equal(controlWithKind(rotary, 'switch').physicalType, 'rotary-selector');
  const changed = controlWithKind(rotary, 'knob');
  assert.equal(changed.physicalType, undefined);
  assert.equal(changed.id, rotary.id);
  const legacy = { id: 'legacy', label: 'Legacy', xMm: 0, yMm: 0, kind: 'switch' as const };
  assert.deepEqual(controlWithKind(legacy, 'button'), { ...legacy, kind: 'button' });
});

test('a change of hardware drops the fields that no longer mean anything', () => {
  const toggle = {
    id: 's',
    label: 'S',
    xMm: 1,
    yMm: 2,
    kind: 'switch' as const,
    axis: 'horizontal' as const,
    color: '#1f5fbf',
  };
  assert.deepEqual(controlWithKind(toggle, 'switch'), toggle);
  assert.deepEqual(controlWithKind(toggle, 'button'), { id: 's', label: 'S', xMm: 1, yMm: 2, kind: 'button' });
  const knob = {
    id: 'k',
    label: 'K',
    xMm: 1,
    yMm: 2,
    kind: 'knob' as const,
    color: '#c8232c',
    bodyFinish: 'metal' as const,
  };
  assert.deepEqual(controlWithKind(knob, 'fader'), {
    id: 'k',
    label: 'K',
    xMm: 1,
    yMm: 2,
    kind: 'fader',
    color: '#c8232c',
  });
  const selector = {
    id: 'r',
    label: 'R',
    xMm: 1,
    yMm: 2,
    kind: 'switch' as const,
    physicalType: 'rotary-selector' as const,
    min: 1,
    max: 4,
    step: 1,
    startDeg: -60,
    endDeg: 60,
  };
  assert.equal(controlWithKind({ ...selector, physicalType: 'toggle' as const }, 'switch').startDeg, undefined);
  assert.deepEqual(controlWithKind(selector, 'joystick'), { id: 'r', label: 'R', xMm: 1, yMm: 2, kind: 'joystick' });
});

test('tilt and cap size go when the hardware can no longer have them', () => {
  const fader = { id: 'f', label: 'F', xMm: 1, yMm: 2, kind: 'fader' as const, angleDeg: 45, capWidthMm: 9 };
  assert.deepEqual(controlWithKind(fader, 'switch'), {
    id: 'f',
    label: 'F',
    xMm: 1,
    yMm: 2,
    kind: 'switch',
    angleDeg: 45,
  });
  assert.deepEqual(controlWithKind(fader, 'knob'), { id: 'f', label: 'F', xMm: 1, yMm: 2, kind: 'knob' });
});

test('shared physical binding labels use generic referenced names and block actuator or modifier removal', () => {
  const controls: Definition['controls'] = [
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
  assert.equal(
    controlDisplayLabel(
      controls,
      controls.find(control => control.id === 'cvType')!,
    ),
    'CV Type (ALT + Stage 8)',
  );
  assert.equal(
    controlDisplayLabel(
      controls,
      controls.find(control => control.id === 'stageButton8')!,
    ),
    'Stage 8',
  );
  const project = {
    definitions: [definition({ id: 'maker/module', controls })],
    instances: [],
    patch: { connections: [], paths: [] },
  } as Project;
  assert.deepEqual(removalImpact(project, 'maker/module', 'control', 'stageButton8', controls), [
    'control cvType uses this physical binding',
  ]);
  assert.deepEqual(removalImpact(project, 'maker/module', 'control', 'alt', controls), [
    'control cvType uses this physical binding',
  ]);
  assert.deepEqual(removalImpact(project, 'maker/module', 'control', 'cvType', controls), []);
});
test('used removals name cables and stored values affecting definition instances', () => {
  const project = {
    instances: [
      { id: 'instance-1', definitionId: 'maker/module', values: { shared: 1 } },
      { id: 'other', definitionId: 'another', values: {} },
    ],
    patch: {
      connections: [
        {
          id: 'cable-1',
          from: { instanceId: 'instance-1', portId: 'shared' },
          to: { instanceId: 'other', portId: 'in' },
        },
      ],
    },
  } as Project;
  assert.deepEqual(removalImpact(project, 'maker/module', 'port', 'shared'), ['cable cable-1 (instance instance-1)']);
  assert.deepEqual(removalImpact(project, 'maker/module', 'control', 'shared'), ['instance instance-1']);
  assert.deepEqual(removalImpact(project, 'maker/module', 'port', 'unused'), []);
});

test('CSV new draft explicitly flags absent registration metadata without fabricating anchors', () => {
  const draft = csvMetadataDraft(module);
  assert.equal(draft.id, '');
  assert.equal(draft.panelHeightMm, 128.5);
  assert.equal(draft.ports.length, 0);
  assert.equal(draft.controls.length, 0);
  assert.match(draft.annotationStatus ?? '', /height, panel revision, layout, and artwork absent/i);
  assert.match(draft.description ?? '', /module ID 42 · CSV record rows 3, 7 ·/i);
  assert.match(draft.description ?? '', /\+5 V: 80 · \+12 V: not supplied · −12 V: 20/);
  assert.equal(draft.depthMm, undefined);
});

test('CSV update changes only supplied metadata and preserves artwork, anchors, and other definition fields', () => {
  const source = definition({
    depthMm: 44,
    passive: false,
    description: 'retain this',
    panelAsset: {
      path: 'panels/a.png',
      source: { url: 'https://example.test/a', label: 'art' },
      registration: 'mapped',
    },
  });
  const merged = mergeCSVMetadata(source, module, {
    manufacturer: module.manufacturer,
    model: module.model,
    hp: module.hp,
    depthMm: undefined,
    passive: undefined,
  });
  assert.equal(merged.manufacturer, module.manufacturer);
  assert.equal(merged.model, module.model);
  assert.equal(merged.hp, module.hp);
  assert.equal(merged.depthMm, 44);
  assert.equal(merged.passive, false);
  assert.deepEqual(merged.ports, source.ports);
  assert.deepEqual(merged.controls, source.controls);
  assert.equal(merged.panelAsset, source.panelAsset);
  assert.equal(merged.description, source.description);
  assert.equal(
    merged.sources.filter(item =>
      item.label.match(/Imported ModularGrid CSV metadata · module ID 42 · CSV record rows 3, 7 ·/i),
    ).length,
    1,
  );
  assert.equal(
    merged.sources.some(item => item.url === 'https://example.test' && item.label === 'source'),
    true,
  );
  const mergedAgain = mergeCSVMetadata(merged, module, {
    manufacturer: module.manufacturer,
    model: module.model,
    hp: module.hp,
    depthMm: undefined,
    passive: undefined,
  });
  assert.equal(
    mergedAgain.sources.filter(item =>
      item.label.match(/Imported ModularGrid CSV metadata · module ID 42 · CSV record rows 3, 7 ·/i),
    ).length,
    1,
  );
});

test('a CSV record without a maker starts with an empty one to fill in', () => {
  assert.equal(csvMetadataDraft({ ...module, manufacturer: null }).manufacturer, '');
});

test('CSV zero and false are present values, while absent optionals remain preserved', () => {
  const source = definition({ depthMm: 47, passive: true });
  const withValues = { ...module, depthMm: 0, isPassive: false };
  const merged = mergeCSVMetadata(source, withValues, {
    manufacturer: module.manufacturer,
    model: module.model,
    hp: module.hp,
    depthMm: 0,
    passive: false,
  });
  assert.equal(merged.depthMm, 0);
  assert.equal(merged.passive, false);
  const absent = mergeCSVMetadata(source, module, {
    manufacturer: module.manufacturer,
    model: module.model,
    hp: module.hp,
    depthMm: undefined,
    passive: undefined,
  });
  assert.equal(absent.depthMm, 47);
  assert.equal(absent.passive, true);
});
