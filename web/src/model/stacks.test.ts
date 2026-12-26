import assert from 'node:assert/strict';
import test from 'node:test';
import { jackStack, joinedOutputs, restack, stackName } from './stacks.ts';
import { cable, jack, patched } from './testProject.ts';

const ids = (cables: readonly { id: string }[]) => cables.map(({ id }) => id).join(' ');

test('a stack lists the cables of a jack in project order, whichever end is plugged in', () => {
  const project = patched(
    cable('1', 'a.out1', 'b.in1'),
    cable('2', 'c.out1', 'd.in1'),
    cable('3', 'b.mult1', 'a.out1'),
  );
  assert.equal(ids(jackStack(project, jack('a.out1'))), '1 3');
  assert.equal(stackName(project, jack('a.out1')), 'A · OUT1 - 2 cables');
  assert.equal(stackName(project, jack('d.in1')), 'D · IN1 - 1 cable');
  assert.equal(stackName(project, jack('d.in2')), 'D · IN2');
});

test('restacking swaps only the places the listed cables already have', () => {
  const project = patched(
    cable('1', 'a.out1', 'b.in1'),
    cable('2', 'c.out1', 'd.in1'),
    cable('3', 'a.out1', 'b.in2'),
    cable('4', 'a.out1', 'c.in1'),
  );
  assert.equal(ids(restack(project, jack('a.out1'), ['4', '1', '3']).patch.connections), '4 2 1 3');
  assert.equal(restack(project, jack('a.out1'), ['1', '3', '4']), project);
  assert.throws(() => restack(project, jack('a.out1'), ['1', '3']), /have changed/);
  assert.throws(() => restack(project, jack('a.out1'), ['1', '1', '3']), /have changed/);
});

test('outputs are joined across a whole group of connected jacks', () => {
  const joined = joinedOutputs(
    patched(
      cable('1', 'a.out1', 'b.mult1'),
      cable('2', 'c.in1', 'b.mult1'),
      cable('3', 'c.in1', 'd.out1'),
      cable('4', 'a.out2', 'd.in2'),
      cable('5', 'a.out2', 'c.in2'),
    ),
  );
  assert.equal(joined(jack('b.mult1')), true);
  assert.equal(joined(jack('c.in1')), true);
  assert.equal(joined(jack('d.in2')), false, 'one output split over two inputs is an ordinary stack');
  assert.equal(joined(jack('b.in1')), false);
});
