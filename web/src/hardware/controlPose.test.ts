import assert from 'node:assert/strict';
import test from 'node:test';
import type { Control } from '../generated/contracts.ts';
import { asDrawn, detentAngles, leanAt, pointerAt, showsValue, turnAt, wayTo } from './controlPose.ts';

const control = (more: Partial<Control>): Control => ({ id: 'a', label: 'A', xMm: 1, yMm: 1, kind: 'knob', ...more });
const degrees = (radians: number | null) => (radians === null ? null : Math.round((radians * 180) / Math.PI));

test('a knob without a known range is a dial from 0 to 10, and shows nothing it could not point at', () => {
  assert.deepEqual(
    [0, 5, 10].map(value => degrees(turnAt(control({}), value))),
    [-150, 0, 150],
  );
  for (const value of [undefined, 440, -1, 'noon']) assert.equal(turnAt(control({}), value), null);
});

test('switches stand at the option that is written down, and stay as drawn without known positions', () => {
  const toggle = control({ kind: 'switch', options: ['low', 'mid', 'high'] }),
    unknown = control({ kind: 'switch', physicalType: 'slide' });
  assert.deepEqual(
    ['low', 'mid', 'high'].map(value => leanAt(toggle, value)),
    [-1, 0, 1],
  );
  assert.equal(wayTo(unknown, 1), null);
});

const selector = (more: Partial<Control> = {}) =>
  control({ kind: 'switch', physicalType: 'rotary-selector', min: 1, max: 4, step: 1, ...more });

test("a selector points at its positions, which run from 7 to 5 o'clock unless the definition says otherwise", () => {
  assert.deepEqual(
    [1, 2, 3, 4].map(value => degrees(turnAt(selector(), value))),
    [-150, -50, 50, 150],
  );
  assert.deepEqual(detentAngles(selector()).map(degrees), [-150, -50, 50, 150]);
  const exact = selector({ startDeg: -60, endDeg: 90 });
  assert.deepEqual(
    [1, 2, 3, 4].map(value => degrees(turnAt(exact, value))),
    [-60, -10, 40, 90],
  );
  assert.deepEqual(detentAngles(exact).map(degrees), [-60, -10, 40, 90]);
});

test('without a setting a selector rests at its first position and a knob mid-turn', () => {
  assert.equal(degrees(pointerAt(selector({ startDeg: -60, endDeg: 90 }), undefined)), -60);
  assert.equal(degrees(pointerAt(selector(), 'noon')), -150);
  assert.equal(pointerAt(control({}), undefined), 0);
  assert.equal(degrees(pointerAt(control({ startDeg: 30, endDeg: 330 }), undefined)), 180);
});

test('a drawn faceplate shows an unnoted knob where 3D does, whatever its range or default', () => {
  for (const knob of [control({}), control({ default: 0, min: 0, max: 10 }), selector()])
    assert.equal(asDrawn(knob).turn, pointerAt(knob, undefined));
});

test('a horizontal toggle stands at its noted setting, the first option being its low end', () => {
  const toggle = control({ kind: 'switch', axis: 'horizontal', options: ['left', 'off', 'right'] });
  assert.deepEqual(
    ['left', 'off', 'right'].map(value => leanAt(toggle, value)),
    [-1, 0, 1],
  );
  assert.equal(showsValue(toggle, 'right'), true);
});

test('where a joystick stands is not drawn', () => {
  assert.equal(showsValue(control({ kind: 'joystick' }), 'top left'), false);
});
