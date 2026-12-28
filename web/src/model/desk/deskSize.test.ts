import assert from 'node:assert/strict';
import test from 'node:test';
import { DESK_LIMITS } from '../../generated/contracts.ts';
import { deskHolds, deskUnder } from './deskSize.ts';
import { cornersOf, outlinesAt, rectAround } from './outline.ts';

const rack = { size: { width: 600, depth: 400 }, beside: [{ id: 'lying', minX: 320, maxX: 520, minZ: 0, maxZ: 150 }] };

test('an empty desk is the smallest one, around the origin', () => {
  const empty = deskUnder([]),
    small = deskUnder(outlinesAt({ size: { width: 0, depth: 0 }, beside: [] }, { x: 0, z: 0 }));
  assert.deepEqual(empty, small);
  assert.deepEqual(
    [empty.maxX - empty.minX, empty.maxZ - empty.minZ, empty.minX + empty.maxX],
    [DESK_LIMITS.widthMm.min, DESK_LIMITS.depthMm.min, 0],
  );
  assert.ok(empty.minZ < 0 && empty.maxZ > 0);
  assert.ok(deskHolds([]));
});

test('the desk has its middle at the first thing, wherever that is', () => {
  const at = (x: number) => deskUnder(outlinesAt({ ...rack, beside: [] }, { x, z: 0 }));
  assert.equal(at(400).minX - at(0).minX, 400);
  assert.equal(at(400).maxX - at(0).maxX, 400);
});

test('what lies beside a rack turns with it and takes its part of the desk', () => {
  const [, strip] = outlinesAt(rack, { x: 100, z: 0, turn: 12 }),
    { minX, maxX } = rectAround(strip!);
  assert.deepEqual([Math.round(minX), Math.round(maxX)], [100 - 520, 100 - 320]);
  const first = outlinesAt({ ...rack, beside: [] }, { x: 0, z: 0 }),
    far = { x: 1100, z: 0 };
  assert.ok(
    deskUnder([...first, ...outlinesAt(rack, far)]).maxX >
      deskUnder([...first, ...outlinesAt({ ...rack, beside: [] }, far)]).maxX,
  );
  assert.ok(deskHolds(first) && !deskHolds([...first, cornersOf({ minX: 3000, maxX: 3400, minZ: 0, maxZ: 100 })]));
});
