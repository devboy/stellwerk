import assert from 'node:assert/strict';
import test from 'node:test';
import { elsewhere, next, NO_STEPS, type Step, type Steps } from './steps.ts';

const step = (at: number, on: string, ...ids: string[]): Step => ({
  at,
  on,
  parts: ids.map(id => ({ id, from: `${at - 1}`, to: `${at}` })),
});
const deletion = (at: number, deleted: string[], ...ids: string[]): Step => ({
  ...step(at, '', ...ids),
  on: undefined,
  deleted,
});
const steps = (...undo: Step[]): Steps => ({ ...NO_STEPS, undo });
const at = (list: Steps, ...shown: string[]) => next(list, 'undo', shown).step?.at ?? null;

test('the latest change elsewhere is the last one that touches nothing here, and never a deletion', () => {
  const list = steps(
    step(1, 'desk/a', 'low'),
    step(2, 'desk/b', 'high'),
    deletion(3, ['old']),
    step(4, 'desk/a', 'desk/a'),
  );
  assert.equal(elsewhere(list, ['desk/a', 'low'])[0]?.at, 2);
  assert.equal(elsewhere(list, ['desk/b', 'high'])[0]?.at, 4);
  assert.equal(elsewhere(list, ['desk/a', 'low', 'desk/b', 'high']).length, 0);
});

test('a deletion that changed another desk waits for what was done there since, and is not in the way here', () => {
  const list = steps(step(1, 'desk/a', 'desk/a'), deletion(2, ['old'], 'desk/b'), step(3, 'desk/b', 'desk/b'));
  assert.equal(at(list, 'desk/a'), 1);
  assert.equal(at(list, 'desk/b'), 3);
  assert.equal(at({ ...list, undo: list.undo.slice(0, 2) }, 'desk/a'), 2);
});
