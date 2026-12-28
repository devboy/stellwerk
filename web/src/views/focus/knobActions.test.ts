import assert from 'node:assert/strict';
import test from 'node:test';
import { patched } from '../../model/testProject.ts';
import { NOTHING } from '../../model/selection.ts';
import type { Workbench } from '../../workbench/api.ts';
import { knobActions } from './knobActions.ts';

const inFocus = (rack: object | null) => ({ rack, focusedId: 'a', selection: NOTHING }) as unknown as Workbench;
const chosen = { instanceId: 'a', controlId: 'level' };

test('the knob keys are those of the rack in view, and none without one', () => {
  assert.deepEqual(knobActions(inFocus(null), chosen), []);
  assert.deepEqual(
    knobActions(inFocus({ project: patched() }), chosen).map(({ id }) => id),
    ['knob.next', 'knob.up', 'knob.down', 'knob.forget'],
  );
});
