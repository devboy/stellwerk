import assert from 'node:assert/strict';
import test from 'node:test';
import type { Control } from '../generated/contracts';
import { controlInputState } from './controlValueEditor.ts';

const selector: Control = {
  id: 'switch1',
  label: 'Selector',
  xMm: 1,
  yMm: 1,
  kind: 'switch',
  physicalType: 'rotary-selector',
  min: 1,
  max: 4,
  step: 1,
};

test('explicit rotary selector accepts integer detents and rejects fractional or out-of-range values', () => {
  assert.deepEqual(controlInputState(selector, 1, '1'), { mode: 'number', value: 1, valid: true });
  assert.deepEqual(controlInputState(selector, 4, '4'), { mode: 'number', value: 4, valid: true });
  assert.equal(controlInputState(selector, 1, '2.5').valid, false);
  assert.equal(controlInputState(selector, 1, '5').valid, false);
});

test('explicit rotary selector accepts only tiny range and step float error', () => {
  assert.equal(controlInputState(selector, 1, '0.9999999999').valid, true);
  assert.equal(controlInputState(selector, 4, '4.0000000001').valid, true);
  assert.equal(controlInputState(selector, 1, '0.999999').valid, false);
  assert.equal(controlInputState(selector, 4, '4.000001').valid, false);
  assert.equal(controlInputState(selector, 2, '2.0000000001').valid, true);
  assert.equal(controlInputState(selector, 2, '2.000001').valid, false);
  assert.match(controlInputState({ ...selector, options: ['A', 'B'] }, 1, '1').error ?? '', /descriptor/i);
});

test('where a joystick stands is noted as words', () => {
  const stick: Control = { id: 'j', label: 'J', xMm: 1, yMm: 1, kind: 'joystick' };
  assert.deepEqual(controlInputState(stick, undefined, 'top left'), { mode: 'text', value: 'top left', valid: true });
});

test('legacy switch step metadata does not prevent fractional values within range', () => {
  const control: Control = {
    id: 'legacy-switch',
    label: 'Switch',
    xMm: 1,
    yMm: 1,
    kind: 'switch',
    min: 1,
    max: 4,
    step: 1,
  };
  assert.deepEqual(controlInputState(control, 1, '2.5'), { mode: 'number', value: 2.5, valid: true });
  assert.deepEqual(controlInputState(control, 1, '5'), {
    mode: 'number',
    value: 5,
    valid: false,
    error: 'Enter a value from 1 to 4.',
  });
});

test('boolean touchpad and string options retain their existing editor modes', () => {
  const touchpad: Control = { id: 'button', label: 'Button', xMm: 1, yMm: 1, kind: 'button', physicalType: 'touchpad' };
  assert.deepEqual(controlInputState(touchpad, false, 'true'), { mode: 'boolean', value: true, valid: true });
  const options: Control = {
    id: 'options',
    label: 'Options',
    xMm: 1,
    yMm: 1,
    kind: 'switch',
    physicalType: 'toggle',
    options: ['low', 'high'],
  };
  assert.deepEqual(controlInputState(options, 'low', 'high'), { mode: 'options', value: 'high', valid: true });
});

test('invalid stored string or boolean rotary values stay invalid until explicitly repaired', () => {
  assert.equal(controlInputState(selector, '2', '2').valid, false);
  assert.match(controlInputState(selector, '2', '2').error ?? '', /not numeric/i);
  assert.deepEqual(controlInputState(selector, '2', '3'), { mode: 'number', value: 3, valid: true });

  assert.equal(controlInputState(selector, true, 'true').valid, false);
  assert.deepEqual(controlInputState(selector, true, '4'), { mode: 'number', value: 4, valid: true });
});
