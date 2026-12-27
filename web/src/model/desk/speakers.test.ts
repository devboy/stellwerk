import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { capturePatch, placePatch } from '../../planning/model/savedPatch.ts';
import { cable, patched } from '../testProject.ts';
import { MONITOR_MODULE, speakerStep } from './speakers.ts';

/** A rack of the first version as it is read: the monitor lies on the desk with two cables and the tags of the mix. */
function firstVersionRack(): Project {
  const project = patched(
    cable('voice', 'b.out1', 'a.in1'),
    { ...cable('left', 'a.out1', 'm.inputL'), color: '#e7bb68', annotation: 'to the left' },
    cable('right', 'a.out2', 'm.inputR'),
  );
  project.definitions.push({
    ...project.definitions[0]!,
    id: MONITOR_MODULE,
    model: 'External stereo monitor',
    ports: ['inputL', 'inputR'].map(id => ({ id, label: id, xMm: 0, yMm: 0, direction: 'in' })),
  });
  project.instances.push({ id: 'm', definitionId: MONITOR_MODULE, status: 'off-rack', values: {} });
  project.patch.paths = [
    { id: '1', label: 'Audio', color: '#83bbff', annotation: '', connectionIds: ['voice', 'left', 'right'] },
    { id: '2', label: 'Gate', color: '#83bbff', annotation: '', connectionIds: ['voice'] },
  ];
  return project;
}

const onDesk = { thing: 'rack', cables: [] };
const ids = () => {
  let next = 0;
  return () => `new-${++next}`;
};

test('the cables of the monitor go to the speakers with colour and note, and the monitor goes', () => {
  const project = firstVersionRack(),
    step = speakerStep(project, ['m'], onDesk, ids())!;
  const rack = step.rack(project);
  assert.deepEqual(
    rack.instances.map(({ id }) => id),
    ['a', 'b', 'c', 'd'],
  );
  assert.deepEqual(
    rack.patch.connections.map(({ id }) => id),
    ['voice'],
  );
  assert.deepEqual(
    rack.patch.paths.map(({ label, connectionIds }) => [label, connectionIds]),
    [
      ['Audio', ['voice']],
      ['Gate', ['voice']],
    ],
  );
  assert.deepEqual(
    step.ops
      .flatMap(op => op.connect?.cable ?? [])
      .map(({ from, to, color, annotation }) => ({ from, to, color, annotation })),
    [
      {
        from: { thing: 'rack', instance: 'a', port: 'out1', was: 'A · OUT1' },
        to: { thing: 'speakers', port: 'left', was: 'Speakers, Left' },
        color: '#e7bb68',
        annotation: 'to the left',
      },
      {
        from: { thing: 'rack', instance: 'a', port: 'out2', was: 'A · OUT2' },
        to: { thing: 'speakers', port: 'right', was: 'Speakers, Right' },
        color: '#83bbff',
        annotation: undefined,
      },
    ],
  );
});

test('the cables keep their tags at the speakers, and join a tag of that name on the desk', () => {
  const project = firstVersionRack(),
    tagsOf = (step: ReturnType<typeof speakerStep>) => step!.ops.flatMap(op => op.tag?.tag ?? []);
  const fresh = tagsOf(speakerStep(project, ['m'], onDesk, ids()));
  assert.deepEqual(
    fresh.map(({ label, color, connectionIds }) => [label, color, connectionIds]),
    [['Audio', '#83bbff', ['new-1', 'new-2']]],
  );
  const tags = [{ id: 'mix', label: 'audio', annotation: '', color: '#ffffff' }],
    [joined, ...more] = tagsOf(speakerStep(project, ['m'], { ...onDesk, tags }, ids()));
  assert.deepEqual([joined!.id, joined!.color, more], ['mix', '#ffffff', []]);
});

test('a saved patch still opens afterwards and names the two cables that are with the speakers now', () => {
  const project = firstVersionRack(),
    saved = capturePatch(project, null),
    rack = speakerStep(project, ['m'], onDesk, ids())!.rack(project);
  const { project: opened, missing } = placePatch(rack, saved, null);
  assert.deepEqual(
    missing.map(({ cable }) => cable.id),
    ['left', 'right'],
  );
  assert.deepEqual(
    opened.patch.paths.map(({ connectionIds }) => connectionIds),
    [['voice'], ['voice']],
  );
});

test('a variation keeps its own monitor until it takes the step itself', () => {
  const rack = firstVersionRack(),
    variation = firstVersionRack();
  speakerStep(rack, ['m'], onDesk, ids())!.rack(rack);
  assert.equal(
    speakerStep(variation, ['m'], { thing: 'variation', cables: [] }, ids())!.ops.filter(op => op.connect).length,
    2,
  );
});

test('a monitor in a row leaves it, and a cable that is at the speakers already is not put twice', () => {
  const project = firstVersionRack();
  project.case.placements.push({ instanceId: 'm', rowId: 'r', xHp: 40 });
  const [first] = speakerStep(project, ['m'], onDesk, ids())!.ops;
  const step = speakerStep(project, ['m'], { thing: 'rack', cables: [first!.connect!.cable] }, ids())!;
  assert.equal(step.ops.filter(op => op.connect).length, 1);
  assert.ok(!step.rack(project).case.placements.some(({ instanceId }) => instanceId === 'm'));
});

test('only an unlocked monitor gives way to the speakers', () => {
  const project = firstVersionRack();
  assert.equal(speakerStep(project, ['a'], onDesk, ids()), null);
  assert.equal(speakerStep(project, ['a', 'm'], onDesk, ids()), null);
  project.instances.at(-1)!.locked = true;
  assert.equal(speakerStep(project, ['m'], onDesk, ids()), null);
});
