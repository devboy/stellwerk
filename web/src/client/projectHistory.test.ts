import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts';
import { pushUndoSnapshot, recordRedoApplied, recordUndoApplied } from './projectHistory.ts';

const project = (name: string) => ({ name }) as Project;

test('applied mutation adds its prior project to undo and limits retained snapshots', () => {
  const a = project('A'),
    b = project('B'),
    c = project('C'),
    d = project('D');
  assert.deepEqual(pushUndoSnapshot([a, b], c, 3), [a, b, c]);
  assert.deepEqual(pushUndoSnapshot([a, b, c], d, 3), [b, c, d]);
  assert.deepEqual(pushUndoSnapshot([], a, 60), [a]);
});

test('undo and redo move the current canonical project between history stacks', () => {
  const before = project('Before'),
    after = project('After');
  const undone = recordUndoApplied([before], [], after);
  assert.deepEqual(undone, { past: [], future: [after] });
  const redone = recordRedoApplied(undone.past, undone.future, before);
  assert.deepEqual(redone, { past: [before], future: [] });
});
