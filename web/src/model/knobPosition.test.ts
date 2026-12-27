import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Control, Project } from '../generated/contracts.ts';
import {
  clickedOn,
  movedBy,
  notchesFor,
  positionWords,
  positioningOf,
  readPosition,
  withPositionsRead,
} from './knobPosition.ts';
import { patched } from './testProject.ts';

const control = (more: Partial<Control>): Control => ({ id: 'a', label: 'A', xMm: 1, yMm: 1, kind: 'knob', ...more });
const knob = control({}),
  slider = control({ kind: 'fader' }),
  across = control({ kind: 'fader', axis: 'horizontal' }),
  lever = control({ kind: 'switch', options: ['down', 'middle', 'up'] }),
  plain = control({ kind: 'switch' }),
  selector = control({ kind: 'switch', physicalType: 'rotary-selector', min: 0, max: 7, step: 1 });

test('a knob is said as on a clock face, over its own turn and range', () => {
  assert.deepEqual(
    [0, 2.5, 5, 6.5, 10].map(value => positionWords(knob, value)),
    ["7 o'clock", 'half past 9', "12 o'clock", 'half past 1', "5 o'clock"],
  );
  assert.equal(positionWords(control({ min: -5, max: 5 }), 0), "12 o'clock");
});

test('a slider says how far it is, a switch which way or which mark', () => {
  assert.deepEqual(
    [0, 5, 6.5, 10].map(value => positionWords(slider, value)),
    ['all the way down', 'halfway', '6.5 of 10', 'all the way up'],
  );
  assert.equal(positionWords(across, 10), 'all the way right');
  assert.deepEqual(
    [positionWords(lever, 'middle'), positionWords(plain, true), positionWords(selector, 2)],
    ['middle', 'up', 'position 2'],
  );
});

test('encoders, knobs without a pointer, pads, buttons without states and sticks have no position', () => {
  for (const kind of ['encoder', 'button', 'joystick', 'touchpoint'] as const)
    assert.deepEqual([positioningOf(control({ kind })), positionWords(control({ kind }), 5)], [null, null]);
  assert.equal(positioningOf(control({ mark: 'none' })), null);
});

test('turning stops at the ends, clicking a switch goes round', () => {
  assert.equal(movedBy(knob, undefined, 1), 5.5);
  assert.equal(movedBy(knob, 6.3, 1), 7);
  assert.equal(movedBy(knob, 9.5, 5), 10);
  assert.equal(movedBy(lever, 'up', 1), 'up');
  assert.equal(movedBy(slider, undefined, 2), 1);
  assert.deepEqual(
    [clickedOn(lever, undefined), clickedOn(lever, 'up'), clickedOn(plain, undefined), clickedOn(plain, true)],
    ['middle', 'down', true, false],
  );
});

test('a drag goes up and to the right, and the other way on a slider that hangs upside down', () => {
  assert.equal(notchesFor(knob, false, 0, -80), 10);
  assert.equal(notchesFor(knob, false, -80, 0), -10);
  assert.equal(notchesFor(slider, true, 0, -80), -10);
  assert.equal(notchesFor(knob, true, 0, -80), 10);
});

test('a drag that trembles between two notches stays at one', () => {
  let notches = 0;
  const seen = [-5, -3, -5, -3, -7, -5, -3, -1].map(dy => (notches = notchesFor(knob, false, 0, dy, notches)));
  assert.deepEqual(seen, [0, 0, 0, 0, 1, 1, 1, 0]);
});

test('a knob that rests at the bottom is said and read over its own turn', () => {
  const under = control({ startDeg: 30, endDeg: 330 });
  assert.equal(positionWords(under, 5), "6 o'clock");
  assert.equal(readPosition(under, "9 o'clock"), 8);
  assert.equal(readPosition(under, "12 o'clock"), undefined);
});

test('what was saved as a setting is read as the position it names', () => {
  assert.equal(readPosition(knob, '6.5'), 6.5);
  assert.equal(readPosition(knob, "2 o'clock"), 7);
  assert.equal(readPosition(knob, 'half past 12'), 5.5);
  assert.equal(readPosition(lever, 'UP'), 'up');
  assert.equal(readPosition(plain, 'on'), true);
  for (const value of [100, '100', 'a bit more', -1, true]) assert.equal(readPosition(knob, value), undefined);
});

test('what is no position is kept in the note of the module', () => {
  const project = patched(),
    definition = project.definitions.find(({ id }) => id === project.instances[0]!.definitionId)!;
  const saved: Project = {
    ...project,
    definitions: project.definitions.map(item =>
      item === definition ? { ...item, controls: [control({ id: 'a', label: 'Level' })] } : item,
    ),
    instances: project.instances.map((item, index) => (index ? item : { ...item, values: { a: 100 }, notes: 'Warm' })),
  };
  const read = withPositionsRead(saved);
  assert.deepEqual([read.instances[0]!.values, read.instances[0]!.notes], [{}, 'Warm\nLevel: 100']);
  assert.equal(withPositionsRead(read), read);
});

test('every value of the first example is a position', () => {
  const read = (path: string) => JSON.parse(readFileSync(new URL(`../../../data/${path}`, import.meta.url), 'utf8'));
  const demo = read('examples/night-shift/rack.json') as Project;
  const definitions = [...new Set(demo.instances.map(({ definitionId }) => definitionId))].map(id =>
    read(`library/${id}/module.json`),
  );
  const rack = { ...demo, definitions };
  assert.equal(withPositionsRead(rack), rack);
});
