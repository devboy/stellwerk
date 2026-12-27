import assert from 'node:assert/strict';
import test from 'node:test';
import type { Port } from '../generated/contracts.ts';
import { jackRing } from './jackRing.ts';

const port = (direction: Port['direction'], socket?: Port['socket']): Port => ({
  id: 'p',
  label: 'P',
  xMm: 0,
  yMm: 0,
  direction,
  ...(socket && { socket }),
});
const at = (direction: Port['direction'], fixed: Port | null, socket?: Port['socket'], occupied = false) =>
  jackRing({ port: port(direction, socket), occupied, own: false, elsewhere: false }, fixed);

test('every jack its plug goes into is ringed, the ones that complete the cable more strongly', () => {
  assert.deepEqual(at('in', port('out')), { form: 'in', strength: 'strong', stacked: false, elsewhere: false });
  assert.deepEqual(at('out', port('out')), { form: 'out', strength: 'faint', stacked: false, elsewhere: false });
  assert.equal(at('in', port('in'))?.strength, 'faint');
  assert.equal(at('both', port('out'))?.strength, 'strong');
});

test('with no fixed end, or one on a passive mult, any direction completes it', () => {
  for (const fixed of [null, port('both')])
    for (const direction of ['in', 'out', 'both'] as const) assert.equal(at(direction, fixed)?.strength, 'strong');
});

test('a plug of another kind gets no ring, an occupied jack says it is stacked on, and the own end none', () => {
  assert.equal(at('in', port('out'), 'hdmi'), null);
  assert.equal(at('in', port('out', 'hdmi')), null);
  assert.equal(at('in', port('out'), undefined, true)?.stacked, true);
  assert.equal(jackRing({ port: port('in'), occupied: false, own: true, elsewhere: false }, port('out')), null);
});
