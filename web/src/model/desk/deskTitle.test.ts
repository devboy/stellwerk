import assert from 'node:assert/strict';
import test from 'node:test';
import { deskTitle } from './deskTitle.ts';

test('a desk goes by its own name, or else by its racks, or without one by its devices', () => {
  const on = { racks: ['Night Shift', 'Skiff'], devices: ['Blackbox', 'TR-1000'] };
  assert.equal(deskTitle({ name: 'Live set', ...on }), 'Live set');
  assert.equal(deskTitle(on), 'Night Shift and Skiff');
  assert.equal(deskTitle({ devices: on.devices }), 'Blackbox and 1 more');
  assert.equal(deskTitle({}), 'New desk');
});
