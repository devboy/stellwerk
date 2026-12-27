import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { missingList, missingOf } from './missingList.ts';

test('the list names maker, module and width, one kind to a line', () => {
  const project = {
    definitions: [
      { id: 'a', manufacturer: 'Müller', model: 'Zwilling', hp: 12, standIn: true, imported: true },
      { id: 'b', manufacturer: 'Make Noise', model: 'Maths', hp: 20 },
    ],
    instances: [{ definitionId: 'a' }, { definitionId: 'a' }, { definitionId: 'b' }],
  } as unknown as Project;
  assert.equal(missingList(missingOf(project)), 'Missing in Stellwerk:\nMüller, Zwilling, 12 HP (× 2)');
});
