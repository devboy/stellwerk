import assert from 'node:assert/strict';
import test from 'node:test';
import type { RackTarget } from '../views/rackGesture.ts';
import { cable, jack, patched } from '../model/testProject.ts';
import { overlayContent } from './labels.ts';

const project = patched(cable('1', 'a.out1', 'b.in1'));
type Showing = Parameters<typeof overlayContent>[0];
const inRack = {
  project,
  selectedInstanceId: null,
  selectedIds: new Set<string>(),
  focusedId: null,
  modulesInHand: null,
  marks: [],
  reportCase: null,
  part: null,
} as unknown as NonNullable<Showing['rack']>;
const rest: Showing = { rack: inRack, selectedCableId: null, menuCableId: null, cableInHand: null };
const knob: RackTarget = { on: 'control', instanceId: 'a', id: 'level' };
const chosenModule = { ...inRack, selectedInstanceId: 'a', selectedIds: new Set(['a']) };
const picked = { rack: chosenModule };

test('the name of a module is written once', () => {
  const unselected = overlayContent(rest, knob, false);
  assert.deepEqual([unselected.title, unselected.pointed], [null, { title: 'Maker A', detail: 'Level · knob' }]);
  const selected = overlayContent({ ...rest, ...picked }, knob, false);
  assert.deepEqual([selected.title?.title, selected.pointed], ['Maker A', { title: 'Level', detail: 'knob' }]);
  assert.equal(overlayContent({ ...rest, ...picked }, { on: 'panel', instanceId: 'a' }, false).pointed, null);
  // The flat view has the names on the rack itself.
  assert.deepEqual(overlayContent({ ...rest, ...picked }, knob, true).title, null);
  assert.equal(
    overlayContent(rest, { on: 'jack', instanceId: 'a', id: 'out1' }, true).pointed?.title,
    'OUT1 - 1 cable',
  );
});

test('grips go with what is selected, and only with an empty hand', () => {
  assert.equal(overlayContent({ ...rest, ...picked }, knob, false).takes, 'a');
  assert.equal(overlayContent({ ...rest, rack: { ...chosenModule, focusedId: 'a' } }, knob, false).takes, null);
  assert.equal(overlayContent({ ...rest, selectedCableId: '1' }, knob, false).pulls, '1');
  assert.equal(
    overlayContent(
      { ...rest, ...picked, selectedCableId: '1', cableInHand: { kind: 'loose', color: '#fff' } },
      knob,
      false,
    ).pulls,
    null,
  );
});

test('a cable with its menu is named by the menu, but each of its plugs still says which end it is', () => {
  const chosen = { ...rest, selectedCableId: '1', menuCableId: '1' };
  assert.equal(overlayContent(chosen, { on: 'cable', cableId: '1' }, false).pointed, null);
  assert.equal(
    overlayContent(chosen, { on: 'plug', cableId: '1', side: 'to', endpoint: jack('b.in1') }, false).pointed?.detail,
    'from A · OUT1 · Audio',
  );
});

test('a chosen thing of the desk shows its grip with an empty hand, and in the hand says whether it fits', () => {
  const things = [{ id: 't', name: 'Octatrack MKII' }],
    desk = { things, selectedThing: 't', inHand: null } as unknown as NonNullable<(typeof rest)['desk']>;
  assert.deepEqual(overlayContent({ ...rest, desk }, knob, false).thing, { takes: 't', label: null });
  const screwedOn = { ...desk, fixedThing: 't' };
  assert.equal(overlayContent({ ...rest, desk: screwedOn }, knob, false).thing.takes, null);
  const hovered = { ...desk, selectedThing: null, pointedThing: 't' };
  assert.deepEqual(overlayContent({ ...rest, desk: hovered }, knob, false).thing.label, { title: 'Octatrack MKII' });
  const held = { ...desk, inHand: { thing: 't', fits: false, why: 'The rack stands there' } };
  assert.deepEqual(overlayContent({ ...rest, desk: held }, knob, false).thing, {
    takes: null,
    label: { title: 'Octatrack MKII', detail: 'The rack stands there', warning: true },
  });
});
