import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskOp, StudioThing } from '../generated/contracts.ts';
import { freePlace } from '../model/desk/freePlace.ts';
import { inMillimetres, inSteps, obstaclesOf, type Standing } from './layout.ts';
import { arrangement, givingWay, studioStanding } from './studio.ts';

const rackAt = (x: number, z: number, id = 'rack'): Standing => ({
  thing: { id, rack: id, place: { x, z } },
  name: 'Night Shift',
  size: { width: 500, depth: 300 },
  beside: null,
  place: inMillimetres({ x, z }),
});

const placesOf = (ops: readonly DeskOp[]): StudioThing[] => ops.map(op => op.studio!);

test('a desk that says nothing has each at its starting place, and the first change writes that down', () => {
  const rack = rackAt(0, 0),
    studio = studioStanding([rack], []);
  assert.deepEqual(
    studio.map(item => item.studio),
    ['plant', 'lamp', 'cactus', 'headphones'],
  );
  const written = placesOf(givingWay(studio, [rack]));
  assert.deepEqual(
    studioStanding([rack], written).map(item => item.place),
    studio.map(item => item.place),
  );
});

test('moving the rack moves nothing that it is not put on', () => {
  const rack = rackAt(0, 0),
    kept = placesOf(givingWay(studioStanding([rack], []), [rack])),
    moved = rackAt(2, 1);
  assert.deepEqual(givingWay(studioStanding([rack], kept), [moved]), []);
  assert.deepEqual(arrangement(studioStanding([moved], kept), kept), kept);
});

test('a thing that a rack is put on steps aside, in the same step', () => {
  const rack = rackAt(0, 0),
    kept = placesOf(givingWay(studioStanding([rack], []), [rack])),
    cactus = kept.find(item => item.kind === 'cactus')!.place!,
    onIt = rackAt(cactus.x, cactus.z),
    ops = givingWay(studioStanding([rack], kept), [onIt]);
  const aside = ops.find(op => op.studio!.kind === 'cactus')!.studio!.place!;
  assert.notDeepEqual(aside, cactus);
  const after = studioStanding(
    [onIt],
    placesOf(ops).concat(kept.filter(k => !ops.some(o => o.studio!.kind === k.kind))),
  );
  assert.deepEqual(givingWay(after, [onIt]), []);
});

test('what was taken off stays off', () => {
  const studio = studioStanding([rackAt(0, 0)], [{ kind: 'lamp', off: true }]);
  assert.ok(!studio.some(item => item.studio === 'lamp'));
  assert.deepEqual(arrangement(studio, [{ kind: 'lamp', off: true }])[0], { kind: 'lamp', off: true });
});

test('a new thing lands where it would without a cactus there, and the cactus steps aside', () => {
  const rack = rackAt(0, 0),
    added = inSteps(freePlace(rack.size, false, obstaclesOf([rack]))!),
    studio = studioStanding([rack], [{ kind: 'cactus', place: added }]),
    ops = givingWay(studio, [rack, rackAt(added.x, added.z, 'other')]);
  assert.notDeepEqual(ops.find(op => op.studio!.kind === 'cactus')!.studio!.place, added);
});
