import assert from 'node:assert/strict';
import test from 'node:test';
import { oneCable, oneModule, NOTHING } from '../model/selection.ts';
import { cable, patched } from '../model/testProject.ts';
import { cablesToLight, type Looking } from './highlighting.ts';

const project = patched(cable('1', 'a.out1', 'b.in1'), cable('2', 'a.out2', 'c.in1'), cable('3', 'd.out1', 'c.in2'));
const rest: Looking = {
  hand: 'empty',
  pointed: null,
  searching: false,
  tagged: null,
  selection: NOTHING,
  part: null,
  focused: false,
  shown: 'all',
};
const lit = (looking: Partial<Looking>) => {
  const cables = cablesToLight(project, { ...rest, ...looking });
  return cables && [...cables].sort();
};

test('at rest, and with a module selected, nothing is dimmed', () => {
  assert.equal(lit({}), null);
  assert.equal(lit({ selection: oneModule('a') }), null);
});

test('chosen cables stay while the others step back', () => {
  assert.deepEqual(lit({ selection: oneCable('1') }), ['1']);
});

test('a cable in the hand or a list over the rack lets every plugged cable step back', () => {
  assert.deepEqual(lit({ hand: 'cable' }), []);
  assert.deepEqual(lit({ searching: true }), []);
  assert.equal(lit({ hand: 'modules' }), null);
});

test('what a layer points at wins over everything else', () => {
  assert.deepEqual(lit({ hand: 'cable', pointed: new Set(['3']) }), ['3']);
});

test('cables asked for by tag stay, together with the selected ones', () => {
  assert.deepEqual(lit({ tagged: new Set(['1']), selection: oneCable('3') }), ['1', '3']);
});

test('in focus, or with only the selection shown, the cables of what is selected stand out', () => {
  assert.deepEqual(lit({ focused: true, selection: oneModule('a') }), ['1', '2']);
  assert.deepEqual(lit({ shown: 'selected', selection: oneModule('c') }), ['2', '3']);
  assert.deepEqual(
    lit({ focused: true, selection: oneModule('a'), part: { instanceId: 'a', kind: 'port', id: 'out2' } }),
    ['2'],
  );
  assert.deepEqual(lit({ shown: 'selected', selection: oneCable('3') }), ['3']);
});
