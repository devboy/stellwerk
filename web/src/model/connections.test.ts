import assert from 'node:assert/strict';
import test from 'node:test';
import { cable, patched } from './testProject.ts';
import { cablesBetween, moduleConnections, type PatchedJack } from './connections.ts';

const lines = (jacks: PatchedJack[]) =>
  jacks.map(
    ({ port, cables }) =>
      `${port.id}: ${cables.map(({ cable: { id }, side, other }) => `${id} ${side} ${other.instanceId}.${other.portId}`).join(', ')}`,
  );

test('groups the jacks of a module by direction, in the order of its panel', () => {
  const project = patched(
    cable('1', 'a.out2', 'b.in1'),
    cable('2', 'c.out1', 'a.in2'),
    cable('3', 'a.out1', 'b.in2'),
    cable('4', 'c.out2', 'd.in1'),
  );
  const { inputs, outputs, free } = moduleConnections(project, 'a');
  assert.deepEqual(lines(outputs), ['out1: 3 from b.in2', 'out2: 1 from b.in1']);
  assert.deepEqual(lines(inputs), ['in2: 2 to c.out1']);
  assert.deepEqual(
    free.map(({ id }) => id),
    ['in1', 'mult1', 'mult2'],
  );
});

test('jacks without a direction follow the cable, and a cable within the module shows at both ends', () => {
  const { inputs, outputs } = moduleConnections(
    patched(cable('1', 'a.out1', 'a.mult1'), cable('2', 'a.mult2', 'b.in1')),
    'a',
  );
  assert.deepEqual(lines(outputs), ['out1: 1 from a.mult1', 'mult2: 2 from b.in1']);
  assert.deepEqual(lines(inputs), ['mult1: 1 to a.out1']);
});

test('a stack is one jack with its top cable first, marked where outputs are joined', () => {
  const { inputs } = moduleConnections(
    patched(cable('1', 'b.out1', 'a.in1'), cable('2', 'c.out1', 'a.in1'), cable('3', 'd.out1', 'a.in2')),
    'a',
  );
  assert.deepEqual(lines(inputs), ['in1: 2 to c.out1, 1 to b.out1', 'in2: 3 to d.out1']);
  assert.deepEqual(
    inputs.map(jack => jack.joinedOutputs),
    [true, false],
  );
});

test('finds the cables between several modules', () => {
  const project = patched(cable('1', 'a.out1', 'b.in1'), cable('2', 'a.out2', 'c.in1'), cable('3', 'b.out1', 'b.in2'));
  assert.deepEqual(
    cablesBetween(project, ['a', 'b']).map(({ id }) => id),
    ['1', '3'],
  );
});
