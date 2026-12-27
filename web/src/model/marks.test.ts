import assert from 'node:assert/strict';
import { test } from 'node:test';
import { letsHistoryStep, type Shown } from './marks.ts';

test('Undo and Redo step past a glance while choosing, and not past a look at another state', () => {
  const look = { name: 'Other', marks: [] } as unknown as Shown;
  assert.equal(letsHistoryStep(null), true);
  assert.equal(letsHistoryStep(look), false);
  assert.equal(letsHistoryStep({ ...look, giveWay: () => {} }), true);
});
