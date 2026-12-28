import assert from 'node:assert/strict';
import test from 'node:test';
import { leftDeskWords } from './leftDesk.ts';

test('only a new desk says where the one before is', () => {
  assert.equal(leftDeskWords('Night Shift', false), 'Night Shift is under Desks and racks');
  assert.equal(leftDeskWords('Night Shift', true), null);
});
