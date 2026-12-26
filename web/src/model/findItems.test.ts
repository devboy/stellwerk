import assert from 'node:assert/strict';
import test from 'node:test';
import { findItems } from './findItems.ts';
import { cable, patched } from './testProject.ts';

const project = patched(
  { ...cable('C01', 'a.out1', 'b.in1'), annotation: 'Pitch CV' },
  cable('C02', 'c.out1', 'd.in1'),
);
const found = (query: string) => findItems(project, query).map(({ key }) => key);

test('finds modules, tags and cables by any of their words', () => {
  assert.deepEqual(found('pitch'), ['C01']);
  assert.deepEqual(found('voice'), ['audio']);
  assert.deepEqual(found('d in1 out1'), ['a', 'b', 'c', 'd', 'C02']);
  assert.equal(found('').length, 4 + 1 + 2);
  assert.deepEqual(found('nowhere'), []);
});

test('a name match comes first in its group', () => {
  assert.equal(found('d')[0], 'd');
});
