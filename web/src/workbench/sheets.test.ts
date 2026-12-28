import assert from 'node:assert/strict';
import test from 'node:test';
import { needsRack } from './sheets.ts';

test('only the sheets about a rack are closed where none is in view', () => {
  assert.deepEqual(['desk.put', 'search', 'patch', 'planning.new-rack', 'signal', null].filter(needsRack), []);
  assert.deepEqual(['modules', 'case', 'library', 'definition:a'].filter(needsRack).length, 4);
});
