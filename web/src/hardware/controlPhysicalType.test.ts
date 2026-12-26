import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveControlPhysicalType, rotarySelectorDetentCount } from './controlPhysicalType.ts';

test('resolves legacy button and switch defaults without changing control kinds', () => {
  assert.equal(resolveControlPhysicalType({ kind: 'button' }), 'pushbutton');
  assert.equal(resolveControlPhysicalType({ kind: 'switch' }), 'toggle');
  assert.equal(resolveControlPhysicalType({ kind: 'knob' }), null);
  assert.equal(resolveControlPhysicalType({ kind: 'fader' }), null);
  assert.equal(resolveControlPhysicalType({ kind: 'encoder' }), null);
});

test('explicit touchpad and rotary descriptors override only presentation defaults', () => {
  assert.equal(resolveControlPhysicalType({ kind: 'button', physicalType: 'touchpad' }), 'touchpad');
  assert.equal(resolveControlPhysicalType({ kind: 'switch', physicalType: 'rotary-selector' }), 'rotary-selector');
  assert.equal(resolveControlPhysicalType({ kind: 'switch', physicalType: 'toggle' }), 'toggle');
});

test('derives bounded rotary detent counts only from integral numeric range and step', () => {
  assert.equal(
    rotarySelectorDetentCount({ kind: 'switch', physicalType: 'rotary-selector', min: 1, max: 4, step: 1 }),
    4,
  );
  assert.equal(
    rotarySelectorDetentCount({ kind: 'switch', physicalType: 'rotary-selector', min: 0, max: 3, step: 0.5 }),
    7,
  );
  assert.equal(
    rotarySelectorDetentCount({ kind: 'switch', physicalType: 'rotary-selector', min: 1, max: 100, step: 1 }),
    null,
  );
  assert.equal(
    rotarySelectorDetentCount({ kind: 'switch', physicalType: 'rotary-selector', min: 1, max: 4, step: 0.7 }),
    null,
  );
  assert.equal(rotarySelectorDetentCount({ kind: 'switch', physicalType: 'rotary-selector', min: 1, max: 4 }), null);
  assert.equal(rotarySelectorDetentCount({ kind: 'switch', physicalType: 'toggle', min: 1, max: 4, step: 1 }), null);
});
