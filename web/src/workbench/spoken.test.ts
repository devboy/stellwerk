import assert from 'node:assert/strict';
import test from 'node:test';
import { takeNewCable } from '../model/cableInHand.ts';
import { planDrop, type ModulesInHand } from '../model/moduleInHand.ts';
import { NOTHING, oneCable, oneModule } from '../model/selection.ts';
import { cable, jack, patched } from '../model/testProject.ts';
import { spokenState } from './spoken.ts';

const project = patched(cable('1', 'a.out1', 'b.in1'));
const rest = { hand: { kind: 'empty' }, selection: NOTHING, part: null, focusedId: null } as const;

test('the selection is told with its place, and a jack with what it is and holds', () => {
  assert.equal(spokenState(project, rest), '');
  assert.equal(spokenState(project, { ...rest, selection: oneModule('b') }), 'Maker B, 8 HP, Top, HP 8, selected.');
  assert.equal(
    spokenState(project, { ...rest, selection: oneModule('a'), part: { instanceId: 'a', kind: 'port', id: 'out1' } }),
    'Jack OUT1 of A, output, 1 cable.',
  );
  assert.equal(spokenState(project, { ...rest, selection: oneCable('1') }), 'Cable from A · OUT1 to B · IN1 selected.');
});

test('what is in the hand is told with where it would go', () => {
  assert.equal(
    spokenState(project, {
      ...rest,
      hand: { kind: 'cable', cable: takeNewCable(jack('a.out2'), { color: '#fff' }) },
      selection: oneModule('c'),
      part: { instanceId: 'c', kind: 'port', id: 'in1' },
    }),
    'Cable from A · OUT2 in hand. At C · IN1, Enter plugs in.',
  );
  const modules: ModulesInHand = { ids: ['a'], leader: 'a', grip: null, added: [], formation: null, turned: false };
  assert.equal(
    spokenState(project, {
      ...rest,
      hand: { kind: 'modules', modules, drop: planDrop(project, modules, { on: 'row', rowId: 'r', xHp: 40 }) },
    }),
    'In hand: A to Top, HP 40. Free.',
  );
  const drop = planDrop(project, modules, { on: 'row', rowId: 'r', xHp: 40 });
  assert.equal(
    spokenState(project, { ...rest, hand: { kind: 'modules', modules, drop: { ...drop, error: 'It is locked.' } } }),
    'In hand: A does not fit here. It is locked.',
  );
});
