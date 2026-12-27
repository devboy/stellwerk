import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskOp, StudioThing } from '../generated/contracts.ts';
import { deskUnder } from '../model/desk/deskSize.ts';
import { fits } from '../model/desk/fit.ts';
import { freePlace } from '../model/desk/freePlace.ts';
import { inMillimetres, inSteps, obstaclesOf, outlinesOf, type Standing } from './layout.ts';
import { arrangement, givingWay, hides, studioStanding } from './studio.ts';

const rackAt = (x: number, z: number, id = 'rack'): Standing => ({
  thing: { id, rack: id, place: { x, z } },
  name: 'Night Shift',
  size: { width: 500, depth: 300 },
  beside: [],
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
  const lamp = arrangement(studio, [{ kind: 'lamp', off: true }]).find(item => item.kind === 'lamp');
  assert.deepEqual(lamp, { kind: 'lamp', off: true });
});

test('a new thing lands where it would without a cactus there, and the cactus steps aside', () => {
  const rack = rackAt(0, 0),
    added = inSteps(freePlace(rack.size, false, obstaclesOf([rack]))!),
    studio = studioStanding([rack], [{ kind: 'cactus', place: added }]),
    ops = givingWay(studio, [rack, rackAt(added.x, added.z, 'other')]);
  assert.notDeepEqual(ops.find(op => op.studio!.kind === 'cactus')!.studio!.place, added);
});

/** Each is wholly on the desk the racks and gear make, and on top of nothing. */
function assertOnDesk(standing: readonly Standing[], studio: ReturnType<typeof studioStanding>) {
  const things = standing.flatMap(outlinesOf),
    desk = deskUnder(things),
    all = studio.map(item => outlinesOf(item)[0]!);
  for (const [index, own] of all.entries()) {
    for (const { x, z } of own)
      assert.ok(x > desk.minX && x < desk.maxX && z > desk.minZ && z < desk.maxZ, studio[index]!.name);
    for (const other of [...things, ...all.slice(index + 1)]) assert.ok(fits(own, other, 0), studio[index]!.name);
  }
}

test('all of the studio stands on the desk beside one, two and three devices, and after one is gone', () => {
  const rack = rackAt(0, 0),
    device = (at: number): Standing => ({ ...rackAt(18 + 18 * at, 0, `gear-${at}`), size: { width: 420, depth: 260 } });
  for (const count of [1, 2, 3]) {
    const standing = [rack, ...Array.from({ length: count }, (_, at) => device(at))],
      studio = studioStanding(standing, []);
    assert.equal(studio.length, 4, `${count} devices`);
    assertOnDesk(standing, studio);
    const kept = placesOf(givingWay(studio, standing)),
      fewer = standing.slice(0, -1);
    assertOnDesk(fewer, studioStanding(fewer, kept));
  }
});

test('one at the end of the desk is brought in when the desk moves from under it, and that is written', () => {
  const rack = rackAt(0, 0),
    wide = [rack, rackAt(48, 0, 'other')],
    kept: StudioThing[] = [{ kind: 'cactus', place: { x: 60, z: 4 } }],
    there = studioStanding(wide, kept).find(item => item.studio === 'cactus')!;
  assert.equal(there.moved, false);
  const studio = studioStanding([rack], kept);
  assertOnDesk([rack], studio);
  const written = placesOf(givingWay(studio, [rack])).find(item => item.kind === 'cactus')!;
  assert.notDeepEqual(written.place, kept[0]!.place);
  assert.notEqual(
    givingWay(studioStanding(wide, kept), [rack]).find(op => op.studio!.kind === 'cactus'),
    undefined,
  );
});

test('a place kept just off the desk, or where the cable holder hangs, is left on load', () => {
  const rack = rackAt(0, 0),
    desk = deskUnder(outlinesOf(rack)),
    off = Math.round((desk.minX + 40) / 25) - 3,
    atHolder = -Math.round((rack.size.width / 2 + 60) / 25);
  for (const kind of ['plant', 'lamp', 'cactus', 'headphones'] as const)
    for (const x of [off, atHolder]) {
      const studio = studioStanding([rack], [{ kind, place: { x, z: 0 } }]),
        item = studio.find(found => found.studio === kind)!;
      assert.ok(item.moved, `${kind} at ${x}`);
      assertOnDesk([rack], studio);
      assert.ok(
        outlinesOf(item)[0]!.every(
          corner => corner.x >= -rack.size.width / 2 - 1 || corner.x < -rack.size.width / 2 - 129,
        ),
      );
    }
});

test('nothing of the studio stands before a rack or a device, beside two devices or a second rack', () => {
  const rack = rackAt(0, 0),
    device = (at: number): Standing => ({ ...rackAt(at, 0, `gear-${at}`), size: { width: 300, depth: 200 } });
  for (const standing of [
    [rack, device(20), device(-20)],
    [rack, rackAt(24, 0, 'other')],
  ]) {
    const inFront = { kind: 'plant' as const, place: { x: -10, z: 9 } },
      studio = studioStanding(standing, [inFront]);
    assert.equal(studio.length, 4);
    for (const item of studio) assert.equal(hides(item, standing), undefined, item.name);
    for (const item of studioStanding(standing, placesOf(givingWay(studio, standing))))
      assert.equal(hides(item, standing), undefined, item.name);
  }
});
