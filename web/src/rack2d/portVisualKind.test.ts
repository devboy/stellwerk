import assert from 'node:assert/strict';
import test from 'node:test';
import type { Port } from '../generated/contracts.ts';
import { portVisualKind } from './portVisualKind.ts';

const basePort: Port = { id: 'p', label: 'Signal', xMm: 1, yMm: 2, direction: 'both' };

test('contacts use a solid contact visual while absent and jack types retain the legacy jack visual', () => {
  assert.equal(portVisualKind(basePort), 'jack');
  assert.equal(portVisualKind({ ...basePort, physicalType: 'jack' }), 'jack');
  assert.equal(portVisualKind({ ...basePort, physicalType: 'contact' }), 'contact');
});
