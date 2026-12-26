import assert from 'node:assert/strict';
import test from 'node:test';
import { menuSettings } from './menuSettings.ts';

test('menu settings are spelled out, and where an import found the module is left out', () => {
  const settings = {
    ch1OutputMaximumV: 5,
    cvAAssignment: 'CH1 LEVEL',
    mode: 'AD',
    source: 'ModularGrid',
    sourceRow: 'row-5',
  };
  assert.deepEqual(
    menuSettings({ settings }).map(({ words }) => words),
    ['Ch 1 output maximum 5 V', 'CV A assignment CH1 LEVEL', 'Mode AD'],
  );
});
