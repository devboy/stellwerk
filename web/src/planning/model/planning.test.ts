import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { cable, patched } from '../../model/testProject.ts';
import { compareRacks, isSame } from './compareRacks.ts';
import { comparisonPicture } from './comparisonPicture.ts';
import { historyStates } from './historyStates.ts';
import { capturePatch, clearPatch, isOpenPatch, placePatch } from './savedPatch.ts';
import { describeRebuilt } from './describeRebuilt.ts';
import { isOwnRack, RACK_ID } from './workspace.ts';
import { rackDuring, unpatched } from './rackDuring.ts';
import { patchSteps, rebuildSteps } from './steps.ts';

const place = (project: Project, instanceId: string, xHp: number | null): Project => ({
  ...project,
  case: {
    ...project.case,
    placements: [
      ...project.case.placements.filter(item => item.instanceId !== instanceId),
      ...(xHp === null ? [] : [{ instanceId, rowId: 'r', xHp }]),
    ],
  },
});
const removeInstance = (project: Project, id: string): Project => ({
  ...place(project, id, null),
  instances: project.instances.filter(item => item.id !== id),
});
const set = (project: Project, id: string, values: Record<string, number>): Project => ({
  ...project,
  instances: project.instances.map(item => (item.id === id ? { ...item, values } : item)),
});

test('a saved patch comes back exactly as it was', () => {
  const project = set(patched(cable('c1', 'a.out1', 'b.in1'), cable('c2', 'b.out1', 'c.in1')), 'a', { level: 3 });
  const saved = JSON.parse(JSON.stringify(capturePatch(project)));
  const other = clearPatch(set(project, 'b', { level: 1 }));
  assert.equal(other.patch.connections.length, 0);
  assert.deepEqual(placePatch(other, saved), { project, missing: [], lostControls: [] });
  assert.equal(placePatch(project, saved).project, project);
  assert.ok(isOpenPatch(project, saved) && !isOpenPatch(other, saved));
});

test('cables of a missing module or jack are named and left out', () => {
  const project = patched(
    cable('c1', 'a.out1', 'b.in1'),
    cable('c2', 'b.out1', 'c.in1'),
    cable('c3', 'c.out1', 'd.in2'),
  );
  const saved = capturePatch(project),
    without = removeInstance(clearPatch(project), 'b');
  const fewerJacks = {
    ...without,
    definitions: without.definitions.map(item =>
      item.id === 'def-d' ? { ...item, ports: item.ports.filter(({ id }) => id !== 'in2') } : item,
    ),
  };
  const { project: next, missing } = placePatch(fewerJacks, saved);
  assert.deepEqual(next.patch.connections, []);
  assert.deepEqual(next.patch.paths[0]!.connectionIds, []);
  assert.deepEqual(
    missing.map(({ name, reason }) => [name, reason]),
    [
      ['A OUT1 to B IN1', 'B is not in this rack'],
      ['B OUT1 to C IN1', 'B is not in this rack'],
      ['C OUT1 to D IN2', 'D has no jack IN2'],
    ],
  );
});

test('a comparison goes by jacks, not by cable ids', () => {
  const before = patched(
    cable('c1', 'a.out1', 'b.in1'),
    cable('c2', 'b.out1', 'c.in1'),
    cable('c3', 'c.out1', 'd.in1'),
  );
  const after = {
    ...before,
    patch: {
      ...before.patch,
      connections: [cable('other', 'a.out1', 'b.in1'), cable('c2', 'b.out1', 'c.in2'), cable('new', 'a.out2', 'd.in2')],
    },
  };
  assert.deepEqual(
    compareRacks(before, after).cables.map(({ kind, id }) => [kind, id]),
    [
      ['moved', 'c2'],
      ['added', 'new'],
      ['removed', 'c3'],
    ],
  );
  assert.ok(isSame(compareRacks(before, structuredClone(before))));
});

test('rebuilding clears the way before anything goes in', () => {
  // a and b change places, c goes to the desk; the cable between a and b goes back into the same jacks.
  const before = patched(cable('c1', 'a.out1', 'b.in1'), cable('c2', 'c.out1', 'd.in1')),
    after = clearPatchOf(place(place(place(before, 'a', 8), 'b', 0), 'c', null), 'c2');
  assert.deepEqual(
    rebuildSteps(before, after).map(({ kind, instanceIds }) => [kind, instanceIds.join()]),
    [
      ['unplug', 'a,b'],
      ['unplug', 'c,d'],
      ['take-out', 'a'],
      ['take-out', 'b'],
      ['take-out', 'c'],
      ['put-in', 'b'],
      ['put-in', 'a'],
      ['plug', 'a,b'],
    ],
  );
  assert.deepEqual(rebuildSteps(before, before), []);
});
const clearPatchOf = (project: Project, id: string): Project => ({
  ...project,
  patch: { connections: project.patch.connections.filter(item => item.id !== id), paths: [] },
});

test('progress in the guide belongs to jacks and values, so a changed cable has to be done again', () => {
  const project = set(patched(cable('c1', 'a.out1', 'b.in1')), 'a', { level: 3 }),
    keys = patchSteps(project).map(({ key }) => key);
  const repatched = { ...project, patch: { ...project.patch, connections: [cable('c1', 'a.out1', 'b.in2')] } };
  assert.equal(keys.length, 2);
  assert.notEqual(patchSteps(repatched)[0]!.key, keys[0]);
  assert.equal(patchSteps(repatched)[1]!.key, keys[1]);
});

test('the picture of a comparison only shows removed cables whose jacks are still there', () => {
  const before = patched(cable('c1', 'a.out1', 'b.in1'), cable('c2', 'c.out1', 'd.in1')),
    after = clearPatch(removeInstance(before, 'd'));
  const { project, marks } = comparisonPicture(
    { before: { name: 'Before', project: before }, after: { name: 'After', project: after } },
    compareRacks(before, after),
    'after',
  );
  assert.deepEqual(
    project.patch.connections.map(({ id }) => id),
    ['removed:c1'],
  );
  assert.deepEqual(
    marks.map(({ kind, ...mark }) => [kind, 'cableId' in mark ? mark.cableId : mark.xHp]),
    [
      ['removed', 24],
      ['removed', 'removed:c1'],
    ],
  );
});

test('history is told in the order it happened', () => {
  const first = patched(),
    second = place(first, 'd', 40),
    third = place(second, 'd', 50);
  assert.deepEqual(
    historyStates([first], second, [third]).map(({ text, current }) => [text, current]),
    [
      ['The oldest state kept', false],
      ['Moved D to Top, HP 40', true],
      ['Moved D to Top, HP 50', false],
    ],
  );
});

test('settings without a control are spelled out for the guide', () => {
  const project = patched(),
    settings = { ch1OutputMaximumV: 5, cvAAssignment: 'CH1 LEVEL', channel1DryWet: 'dry', track1Mod1RangeMinimumV: -5 };
  const titles = patchSteps({
    ...project,
    instances: project.instances.map(item => (item.id === 'a' ? { ...item, settings } : item)),
  }).map(({ title }) => title);
  assert.deepEqual(titles, [
    'Set A Ch 1 output maximum to 5 V',
    'Set A CV A assignment to CH1 LEVEL',
    'Set A Channel 1 dry wet to dry',
    'Set A Track 1 mod 1 range minimum to -5 V',
  ]);
});

const cableIds = (project: Project) => project.patch.connections.map(({ id }) => id);
const places = (project: Project) =>
  Object.fromEntries(project.case.placements.map(({ instanceId, xHp }) => [instanceId, xHp]));

test('the guide shows what is done and the present step, and nothing that comes later', () => {
  const project = set(
      patched(cable('c1', 'a.out1', 'b.in1'), cable('c2', 'b.out1', 'c.in1'), cable('c3', 'c.out1', 'd.in1')),
      'a',
      { level: 3 },
    ),
    steps = patchSteps(project),
    start = unpatched(project);
  const at = (index: number, ...done: number[]) =>
    rackDuring(start, project, steps, new Set(done.map(item => steps[item]!.key)), steps[index]!);
  assert.deepEqual(cableIds(at(0)), ['c1']);
  assert.deepEqual(cableIds(at(2, 0)), ['c1', 'c3']);
  assert.deepEqual(at(2, 0, 1).instances[0]!.values, {});
  const last = at(3, 0, 1, 2);
  assert.deepEqual([cableIds(last), last.instances[0]!.values], [['c1', 'c2', 'c3'], { level: 3 }]);
});

test('rebuilding goes from the one rack to the other, also for a cable that keeps its id', () => {
  const before = patched(cable('c1', 'a.out1', 'b.in1'), cable('c2', 'c.out1', 'd.in1')),
    moved = place(place(before, 'a', 40), 'c', null);
  const after = { ...moved, patch: { connections: [cable('c1', 'a.out1', 'b.in2')], paths: [] } },
    steps = rebuildSteps(before, after),
    done = new Set<string>();
  const first = rackDuring(before, after, steps, done, steps[0]!);
  assert.deepEqual([cableIds(first).sort(), places(first)], [['c1', 'c2'], places(before)]);
  for (const step of steps) {
    const now = rackDuring(before, after, steps, done, step);
    assert.equal(new Set(cableIds(now)).size, cableIds(now).length);
    if (step.kind === 'put-in') assert.deepEqual([cableIds(now), places(now)], [[], { a: 40, b: 8, d: 24 }]);
    done.add(step.key);
  }
  const last = rackDuring(before, after, steps, done, steps.at(-1)!);
  assert.deepEqual([last.patch.connections, places(last)], [after.patch.connections, places(after)]);
});

test('a change from outside is put into words', () => {
  const before = patched();
  assert.equal(describeRebuilt(before, place(before, 'b', null)), 'B is missing');
  assert.equal(
    describeRebuilt(before, place(place(place(before, 'b', null), 'c', 50), 'd', 60)),
    'B is missing, C has moved and 1 more changed',
  );
});

test('a cable is always read from the output to the input', () => {
  const [step] = patchSteps(patched(cable('c1', 'b.in1', 'a.out1')));
  assert.deepEqual(
    step!.ends!.map(({ name, role }) => [name, role]),
    [
      ['OUT1', 'output'],
      ['IN1', 'input'],
    ],
  );
});

test('a comparison tells what is different about the case', () => {
  const before = patched(),
    after = structuredClone(before),
    row = after.case.rows[0]!;
  row.capacityHp += 4;
  assert.deepEqual(
    compareRacks(before, after).enclosure.map(({ name }) => name),
    [`${row.label}, width`],
  );
  assert.ok(!isSame(compareRacks(before, after)));
});

test('only copies are marked as tries: the rack and a rack started empty stand for themselves', () => {
  const version = (id: string, fromId?: string) => ({ id, name: id, createdAt: '', fromId });
  assert.deepEqual(
    [version(RACK_ID), version('empty'), version('copy', RACK_ID), version('copy-of-empty', 'empty')].map(isOwnRack),
    [true, true, false, false],
  );
});

test('a saved control value that does not fit any more is left out and named', () => {
  const project = set(patched(cable('c1', 'a.out1', 'b.in1')), 'a', { level: 8 });
  const saved = capturePatch(project);
  const narrowed = {
    ...clearPatch(set(project, 'a', {})),
    definitions: project.definitions.map(item => ({
      ...item,
      controls: item.controls.map(control => (control.id === 'level' ? { ...control, min: 0, max: 5 } : control)),
    })),
  };
  const { project: next, lostControls } = placePatch(narrowed, saved);
  assert.deepEqual(next.instances.find(item => item.id === 'a')!.values, {});
  assert.deepEqual(next.patch, project.patch);
  assert.equal(lostControls.length, 1);
});
