import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameFirst, holderStands, leastAcross, LEAST_WIDTH_MM } from './subject.ts';

const rack = { kind: 'rack' } as const,
  device = { kind: 'gear' } as const;

test('the cable holder is in the picture on a rack or on a stand of its own, and not otherwise', () => {
  assert.ok(holderStands([device, rack], undefined));
  assert.ok(holderStands([device], { x: 0, z: 0 }));
  assert.ok(!holderStands([device], undefined));
  assert.ok(!holderStands([], undefined));
});

test('only the rack that comes to a desk without one is seen with all of the desk', () => {
  assert.ok(cameFirst([device, device, rack], rack));
  assert.ok(!cameFirst([rack, { kind: 'rack' }], rack));
  assert.ok(!cameFirst([device, rack], device));
});

test('what is narrower than the least width is opened about its middle, what is wider is left alone', () => {
  const [from, to] = leastAcross(100, 200);
  assert.deepEqual([to - from, (from + to) / 2], [LEAST_WIDTH_MM, 150]);
  assert.deepEqual(leastAcross(-LEAST_WIDTH_MM, LEAST_WIDTH_MM), [-LEAST_WIDTH_MM, LEAST_WIDTH_MM]);
});
