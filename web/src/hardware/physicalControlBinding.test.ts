import assert from 'node:assert/strict';
import test from 'node:test';
import type { Control } from '../generated/contracts';
import { isIndependentPhysicalControl, resolveControlPhysicalSite } from './physicalControlBinding.ts';

const actuator: Control = { id: 'stageButton8', label: 'Stage button 8', xMm: 171.5, yMm: 116, kind: 'button' };
const modifier: Control = { id: 'alt', label: 'ALT', xMm: 40, yMm: 120, kind: 'button' };
const logical: Control = {
  id: 'cvType',
  label: 'CV TYPE',
  xMm: 171.5,
  yMm: 116,
  kind: 'button',
  physicalBinding: { actuatorControlId: 'stageButton8', modifierControlId: 'alt' },
};

test('logical control maps to the existing actuator while ordinary controls keep their own sites', () => {
  const controls = [logical, actuator, modifier];
  assert.equal(isIndependentPhysicalControl(logical), false);
  assert.equal(isIndependentPhysicalControl(actuator), true);
  assert.equal(resolveControlPhysicalSite(controls, 'cvType'), actuator);
  assert.equal(resolveControlPhysicalSite(controls, 'stageButton8'), actuator);
  assert.equal(resolveControlPhysicalSite(controls, 'alt'), modifier);
  assert.equal(resolveControlPhysicalSite(controls, 'missing'), null);
});

test('invalid, cross-definition, chained, and cyclic bindings do not fall back to logical coordinates', () => {
  const wrongDefinition = [logical, modifier];
  assert.equal(resolveControlPhysicalSite(wrongDefinition, 'cvType'), null);

  const equalTargets = [
    { ...logical, physicalBinding: { actuatorControlId: 'stageButton8', modifierControlId: 'stageButton8' } },
    actuator,
    modifier,
  ];
  assert.equal(resolveControlPhysicalSite(equalTargets, 'cvType'), null);

  const selfTarget = [
    { ...logical, physicalBinding: { actuatorControlId: 'cvType', modifierControlId: 'alt' } },
    actuator,
    modifier,
  ];
  assert.equal(resolveControlPhysicalSite(selfTarget, 'cvType'), null);

  const chained = [
    logical,
    { ...actuator, physicalBinding: { actuatorControlId: 'alt', modifierControlId: 'cvType' } },
    modifier,
  ];
  assert.equal(resolveControlPhysicalSite(chained, 'cvType'), null);

  const cycle = [
    { ...logical, physicalBinding: { actuatorControlId: 'stageButton8', modifierControlId: 'alt' } },
    { ...actuator, physicalBinding: { actuatorControlId: 'cvType', modifierControlId: 'alt' } },
    modifier,
  ];
  assert.equal(resolveControlPhysicalSite(cycle, 'cvType'), null);
});
