import assert from 'node:assert/strict';
import test from 'node:test';
import { removeCables } from './commands.ts';
import {
  back,
  choose,
  existing,
  follow,
  highlightedCables,
  leaveCable,
  NOTHING,
  oneCable,
  oneModule,
  START,
  toggleCable,
  toggleModule,
  type Selection,
} from './selection.ts';
import { cable, patched } from './testProject.ts';

const project = patched(cable('1', 'a.out1', 'b.in1'), cable('2', 'b.out1', 'c.in1'));
const cableOne = oneCable('1');

test('only cables dim the others, and several of them can be selected', () => {
  assert.equal(highlightedCables(NOTHING), null);
  assert.equal(highlightedCables(oneModule('a')), null);
  assert.deepEqual([...highlightedCables(cableOne)!], ['1']);
  assert.deepEqual([...highlightedCables(toggleCable(cableOne, '2'))!], ['1', '2']);
  assert.equal(toggleCable(cableOne, '1'), NOTHING);
  assert.deepEqual([...highlightedCables(oneModule('a'), '2')!], ['2']);
});

test('modules are added to and taken out of a selection', () => {
  const both = toggleModule(oneModule('a'), 'b');
  assert.deepEqual(both, { kind: 'modules', ids: ['a', 'b'], primary: 'b' });
  assert.deepEqual(toggleModule(both, 'b'), oneModule('a'));
  assert.equal(toggleModule(oneModule('a'), 'a'), NOTHING);
});

test('a selection loses what the project no longer has', () => {
  assert.equal(existing(project, cableOne), cableOne);
  assert.equal(existing(removeCables(project, ['1']), cableOne), NOTHING);
  assert.deepEqual(existing(project, { kind: 'modules', ids: ['gone', 'b'], primary: 'gone' }), oneModule('b'));
  const both: Selection = { kind: 'modules', ids: ['a', 'b'], primary: 'a' };
  assert.equal(existing(project, both), both);
});

test('after a cable is removed no other cable is selected', () => {
  const other: Selection = oneCable('2');
  assert.deepEqual(
    leaveCable(project, follow(follow(choose(oneModule('a')), other), cableOne)),
    choose(oneModule('a')),
  );
  assert.equal(leaveCable(project, follow(choose(other), cableOne)), START);
});

test('going back retraces the jumps and skips what has been removed', () => {
  const trail = follow(follow(choose(oneModule('a')), cableOne), oneModule('b'));
  assert.deepEqual(back(project, trail).current, cableOne);
  assert.deepEqual(back(project, back(project, trail)), choose(oneModule('a')));
  assert.deepEqual(back(removeCables(project, ['1']), trail), choose(oneModule('a')));
  assert.equal(back(project, choose(cableOne)), START);
  assert.deepEqual(back(project, follow(START, cableOne)), START);
});

test('a module hit while cables are being collected leaves them as they are', () => {
  const two = toggleCable(oneCable('1'), '2');
  assert.equal(toggleModule(two, 'a'), two);
  assert.equal(toggleModule(oneCable('1'), 'a').kind, 'cables');
});
