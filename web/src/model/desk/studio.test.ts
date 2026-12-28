import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskOp, StudioThing } from '../../generated/contracts.ts';
import { deskUnder } from './deskSize.ts';
import { STUDIO_SIZE } from './decor.ts';
import { fits } from './fit.ts';
import { outlineAt } from './outline.ts';
import { sightOf } from './sight.ts';
import { freePlace } from './freePlace.ts';
import { nextPlace } from './nextPlace.ts';
import { inMillimetres, inSteps, obstaclesOf, outlinesOf, type Standing } from './layout.ts';
import { arrangement, givingWay, studioStanding } from './studio.ts';

const rackAt = (x: number, z: number, id = 'rack'): Standing => ({
  thing: { id, rack: id, place: { x, z } },
  name: 'Night Shift',
  size: { width: 500, depth: 300 },
  beside: [],
  place: inMillimetres({ x, z }),
});

const placesOf = (ops: readonly DeskOp[]): StudioThing[] => ops.map(op => op.studio!);

const holderOf = (studio: ReturnType<typeof studioStanding>) => studio.find(item => item.studio === 'holder')!;

test('the holder hangs at the left of the first rack, or at its right, and is not written down', () => {
  const rack = rackAt(0, 0),
    left = holderOf(studioStanding([rack], [])),
    right = holderOf(studioStanding([rack], [], { right: true }));
  assert.ok(left.hung && left.place.x < 0 && right.hung && right.place.x > 0);
  assert.ok(!givingWay(studioStanding([rack], []), [rack]).some(op => op.holder));
});

test('its stand stays where it was put, and steps aside as the others do', () => {
  const rack = rackAt(0, 0),
    holder = { stand: { x: 30, z: 4 } },
    studio = studioStanding([rack], [], holder),
    stand = holderOf(studio);
  assert.ok(!stand.hung && stand.placed);
  assert.deepEqual(stand.thing.place, holder.stand);
  const ops = givingWay(studio, [rack, rackAt(30, 4, 'other')], holder);
  assert.notDeepEqual(ops.find(op => op.holder)!.holder!.stand, holder.stand);
});

test('a case too low to hang it on has the stand beside it, which can be taken', () => {
  const rack = { ...rackAt(0, 0), hangs: false },
    stand = holderOf(studioStanding([rack], []));
  assert.ok(!stand.hung && !stand.placed && stand.place.x < 0);
});

test('a desk that says nothing has each at its starting place, and the first change writes that down', () => {
  const rack = rackAt(0, 0),
    studio = studioStanding([rack], []).filter(item => !item.hung);
  assert.deepEqual(
    studio.map(item => item.studio),
    ['plant', 'lamp', 'cactus', 'headphones'],
  );
  const written = placesOf(givingWay(studio, [rack]));
  assert.deepEqual(
    studioStanding([rack], written)
      .filter(item => !item.hung)
      .map(item => item.place),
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
    // With more than one there may be no place left for the largest that is not before something.
    assert.ok(studio.length >= (count > 1 ? 2 : 4), `${count} devices`);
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

/** Whether it stands before one of these, seen from the seat. */
const before = (item: Standing, things: readonly Standing[]) =>
  things.some(thing => {
    const own = outlinesOf(item)[0]!,
      face = outlinesOf(thing)[0]!;
    return (
      own.some(({ z }) => z > Math.max(...face.map(corner => corner.z))) &&
      Math.max(...own.map(({ x }) => x)) > Math.min(...face.map(({ x }) => x)) &&
      Math.min(...own.map(({ x }) => x)) < Math.max(...face.map(({ x }) => x))
    );
  });

test('no place chosen for one is before a rack or a device; a place the desk says is kept there', () => {
  const rack = rackAt(0, 0),
    device = (at: number): Standing => ({ ...rackAt(at, 0, `gear-${at}`), size: { width: 300, depth: 200 } });
  for (const standing of [
    [rack, device(20), device(-20)],
    [rack, rackAt(24, 0, 'other')],
  ]) {
    for (const item of studioStanding(standing, []).filter(found => !found.hung))
      assert.ok(!before(item, standing), item.name);
    const byHand: StudioThing[] = [{ kind: 'cactus', place: { x: 0, z: 11 } }],
      cactus = studioStanding(standing, byHand).find(item => item.studio === 'cactus')!;
    assert.deepEqual(cactus.thing.place, byHand[0]!.place);
    assert.ok(before(cactus, standing) && !cactus.moved);
    // A change of the desk that lands nothing on it leaves it there too.
    const ops = placesOf(givingWay(studioStanding(standing, byHand), standing));
    assert.ok(!ops.some(op => op.kind === 'cactus'));
  }
});

test('one that something lands on steps aside, and not into the front', () => {
  const rack = rackAt(0, 0),
    kept: StudioThing[] = [{ kind: 'cactus', place: { x: 24, z: 0 } }],
    other = rackAt(24, 0, 'other'),
    aside = placesOf(givingWay(studioStanding([rack], kept), [rack, other])).find(item => item.kind === 'cactus')!,
    cactus = studioStanding([rack, other], [aside]).find(item => item.studio === 'cactus')!;
  assert.ok(!before(cactus, [rack, other]));
});

test('the leaves of the plant, not its pot, keep off the racks and out of their sight', () => {
  const rack = rackAt(0, 0),
    standing = [rack, rackAt(48, 0, 'other')],
    plant = studioStanding(standing, []).find(item => item.studio === 'plant');
  if (!plant) return;
  const { crown } = STUDIO_SIZE.plant,
    leaves = outlineAt({ width: 2 * crown, depth: 2 * crown }, plant.place);
  for (const thing of standing) assert.ok(fits(leaves, sightOf(outlinesOf(thing)[0]!), 0), thing.thing.id);
});

test('taking the last thing off writes nothing down, also with a place the user has chosen', () => {
  const rack = rackAt(0, 0);
  for (const kept of [[], [{ kind: 'cactus', place: { x: 30, z: 4 } }]] satisfies StudioThing[][])
    assert.deepEqual(givingWay(studioStanding([rack], kept), []), []);
});

test('the first device put on an emptied desk stands where it would on a new one', () => {
  const device = { ...rackAt(0, 0, 'gear'), size: { width: 300, depth: 200 } },
    kept = placesOf(givingWay(studioStanding([rackAt(2, 1)], []), []));
  assert.deepEqual(nextPlace(device.size, false, obstaclesOf([])), { x: 0, z: 0 });
  assert.deepEqual(studioStanding([device], kept), studioStanding([device], []));
});
