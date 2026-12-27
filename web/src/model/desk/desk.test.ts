import assert from 'node:assert/strict';
import test from 'node:test';
import { createCaseKit } from '../../rack3d/body/kit.ts';
import { buildCabinet } from '../../rack3d/cabinet.ts';
import { DESK_LIMITS, type Case, type Project } from '../../generated/contracts.ts';
import { foldCase } from '../foldCase.ts';
import { LAKE_BUILT } from '../libraryCases.ts';
import { travelCase } from '../travelCase.ts';
import { lampAndPlant, smallThings, speakerPlaces } from './decor.ts';
import { deskFor, fitsDesk } from './deskSize.ts';
import { fits } from './fit.ts';
import { freePlace } from './freePlace.ts';
import { caseOutline, cornersOf, frameAt, outlineAt, rectAround, turnedPoint, type Rect } from './outline.ts';
import { snappedPlace, turnedBy } from './place.ts';

const rect = (width: number, depth: number, x = 0, z = 0): Rect => ({
  minX: x - width / 2,
  maxX: x + width / 2,
  minZ: z - depth / 2,
  maxZ: z + depth / 2,
});
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} is not ${expected}`);

test('the outline of a case holds all of its body, whatever kind it is', () => {
  const cases = {
    lake: LAKE_BUILT,
    travel: { body: 'travel', ...travelCase({ hp: 104, rows: 2, base: true }) },
    fold: { body: 'fold', ...foldCase({ hp: 104, rows: 2 }) },
  };
  for (const [kind, made] of Object.entries(cases)) {
    const cabinet = buildCabinet({ case: made as Case } as Project, createCaseKit()),
      own = caseOutline(cabinet.bounds);
    for (const { minX, maxX, points } of cabinet.outlines) {
      assert.ok(own.minX <= minX && own.maxX >= maxX, `${kind} is wider than its outline`);
      for (const { z } of points) assert.ok(own.minZ <= z + 1e-6 && own.maxZ >= z - 1e-6, `${kind} is deeper`);
    }
  }
});

test('things fit with 10 mm between their true outlines, turned or not', () => {
  const still = outlineAt({ width: 200, depth: 100 }, { x: 0, z: 0 });
  assert.ok(fits(still, outlineAt({ width: 200, depth: 100 }, { x: 210, z: 0 })));
  assert.ok(!fits(still, outlineAt({ width: 200, depth: 100 }, { x: 209, z: 0 })));
  assert.ok(!fits(still, outlineAt({ width: 20, depth: 20 }, { x: 0, z: 0 })));
  // Turned by 45 degrees, a square reaches further along the axes, but leaves its corners free.
  const square = { width: 100, depth: 100 },
    corner = outlineAt(square, { x: 0, z: 0, turn: 3 });
  assert.ok(!fits(corner, outlineAt(square, { x: 125, z: 0 })));
  assert.ok(fits(corner, outlineAt(square, { x: 100, z: 100 })));
  assert.ok(!fits(outlineAt(square, { x: 0, z: 0 }), outlineAt(square, { x: 100, z: 100 })));
});

test('a place snaps to the grid and a turn comes round after a whole circle', () => {
  assert.deepEqual(snappedPlace({ x: 137, z: -12, turn: 2 }), { x: 125, z: 0, turn: 2 });
  assert.equal(turnedBy(23, 1), 0);
  assert.equal(turnedBy(0, -1), 23);
});

test('a thing turns about the middle of its outline, which lands at its place', () => {
  const own = { minX: -100, maxX: 100, minZ: -300, maxZ: 100 },
    { x, z, yaw } = frameAt(own, { x: 500, z: -50, turn: 1 }, { x: 0, z: -100 });
  const middle = turnedPoint({ x: 0, z: -100 }, yaw);
  near(middle.x + x, 500);
  near(middle.z + z, -150);
  const unmoved = frameAt(own, { x: 0, z: 0 }, { x: 0, z: -100 });
  assert.deepEqual(unmoved, { x: 0, z: 0, yaw: 0 });
});

const case104 = rect(625, 433),
  box = { width: 340, depth: 184 };

const rackAt = (at: Rect) => ({ outline: cornersOf(at), tall: true });
/** Puts things on the desk one after the other, each where it is offered a place. */
function putAll(sizes: readonly { width: number; depth: number; tall?: boolean }[]) {
  const standing = [rackAt(case104)];
  return sizes.map(size => {
    const place = freePlace(size, !!size.tall, standing)!,
      outline = outlineAt(size, place);
    assert.ok(standing.every(other => fits(outline, other.outline)));
    assert.ok(place.x % 25 === 0 && place.z % 25 === 0);
    standing.push({ outline, tall: !!size.tall });
    return rectAround(outline);
  });
}

test('gear stands beside the case in two rows, and small boxes fill the gaps', () => {
  const [octatrack, rytm, xone, thru, boum] = putAll([
    box,
    { width: 385, depth: 225 },
    { width: 190, depth: 314 },
    { width: 101, depth: 47 },
    { width: 145, depth: 150 },
  ]) as [Rect, Rect, Rect, Rect, Rect];
  assert.ok(octatrack.minX > case104.maxX && case104.maxZ - octatrack.maxZ < 25);
  // The second one stands behind the first, with room for its plugs, and not behind the case.
  assert.ok(rytm.maxZ <= octatrack.minZ - 70 && rytm.minX > case104.maxX);
  assert.ok(xone.minX > rytm.maxX);
  assert.ok(thru.maxZ <= xone.minZ - 70 && thru.maxX <= xone.maxX);
  const all = [octatrack, rytm, xone, thru, boum];
  assert.ok(Math.max(...all.map(({ maxX }) => maxX)) < 1200, 'the line is as long as with one row');
  assert.ok(all.every(({ minX }) => minX > case104.maxX));
});

test('once both sides are full, gear stands in front of the middle of the case, with room for its plugs', () => {
  const sides = [rect(900, 550, -810, -60), rect(1000, 550, 860, -60)].map(at => ({
      outline: cornersOf(at),
      tall: false,
    })),
    size = { width: 430, depth: 160 },
    standing = [rackAt(case104), ...sides],
    place = freePlace(size, false, standing)!,
    { minZ } = rectAround(outlineAt(size, place));
  assert.equal(place.x, 0);
  assert.ok(minZ - case104.maxZ >= 70 && minZ - case104.maxZ < 95);
});

test('a second rack stands in line with the first and hides nothing', () => {
  const [small, rack] = putAll([box, { width: 625, depth: 433, tall: true }]) as [Rect, Rect];
  assert.ok(case104.maxZ - rack.maxZ < 25);
  assert.ok(rack.maxX < case104.minX || rack.minX > small.maxX);
});

test('what stands where the user put it stays out of the way of the rule', () => {
  const askew = outlineAt(box, { x: 600, z: 100, turn: 2 }),
    place = freePlace(box, false, [rackAt(case104), { outline: askew, tall: false }])!;
  assert.ok(fits(outlineAt(box, place), askew, 25));
});

test('where the rows are full there is still a place, until the desk has none', () => {
  const large = { width: 1400, depth: 400 },
    beside = [rect(900, 400, -800), rect(1000, 400, 850)].map(at => ({ outline: cornersOf(at), tall: false })),
    place = freePlace(large, false, [rackAt(case104), ...beside])!;
  assert.ok(place.z > case104.maxZ);
  const full = [rackAt(case104), { outline: cornersOf(rect(3200, 1400, 0, 900)), tall: false }];
  assert.equal(freePlace({ width: 1800, depth: 1300 }, false, full), null);
});

test('one thing gets the desk it always had', () => {
  const wide = deskFor(rect(950, 433, 0, 50), []);
  near(wide.maxX - wide.minX, 950 + 1300);
  const desk = deskFor(case104, []);
  near(desk.maxX - desk.minX, 2000);
  near(desk.maxZ - desk.minZ, 900);
  near(desk.minZ, case104.minZ - 130);
});

test('the desk is as wide as what stands on it asks for, in steps, and lies centred under it', () => {
  const device = rect(340, 184, 900),
    desk = deskFor(case104, [device]);
  near(desk.minX + desk.maxX, case104.minX + device.maxX);
  assert.equal((desk.maxX - desk.minX) % 100, 0);
  assert.ok(desk.maxX >= device.maxX + 150 && desk.minX <= case104.minX - 150);
  const far = [rect(340, 184, 3000)];
  assert.ok(!fitsDesk(case104, far));
  const most = deskFor(case104, far);
  assert.equal(most.maxX - most.minX, DESK_LIMITS.widthMm.max);
});

test('moving a thing over shifts the desk under it, beyond its room makes it wider, and back is as before', () => {
  const at = (left: number, right: number) => deskFor(rect(400, 300, left), [rect(400, 300, right)]),
    width = ({ minX, maxX }: Rect) => maxX - minX,
    start = at(-600, 600),
    shifted = at(-900, 300),
    apart = at(-1200, 600);
  assert.equal(width(shifted), width(start));
  near(shifted.minX, start.minX - 300);
  assert.ok(width(apart) > width(start));
  near(apart.minX + apart.maxX, -600);
  assert.deepEqual(at(-600, 600), start);
});

test('lamp and plant leave a corner that is taken, and the desk if both are', () => {
  const desk = deskFor(case104, []),
    free = lampAndPlant(desk, [case104]);
  assert.ok(free.lamp!.onDesk && free.plant!.onDesk && free.lamp!.x < 0 && free.plant!.x < 0);
  const left = rect(500, 300, desk.minX + 250, desk.minZ + 150),
    moved = lampAndPlant(desk, [case104, left]);
  assert.ok(moved.lamp!.onDesk && moved.plant!.onDesk && moved.lamp!.x > 0 && moved.plant!.x > 0);
  const right = rect(500, 300, desk.maxX - 250, desk.minZ + 150),
    gone = lampAndPlant(desk, [case104, left, right]);
  for (const place of [gone.lamp!, gone.plant!])
    assert.ok(!place.onDesk && (place.x < desk.minX || place.x > desk.maxX));
});

test('a speaker stands at each end of the desk, beyond it', () => {
  const desk = { minX: -1000, maxX: 1000, minZ: -223, maxZ: 677 };
  assert.deepEqual(speakerPlaces(desk), [
    { x: -1280, z: -438 },
    { x: 1280, z: -438 },
  ]);
  assert.deepEqual(
    speakerPlaces({ ...desk, maxX: 1400 }).map(({ x }) => x),
    [-1280, 1680],
  );
});

test('the cactus and the headphones are on top of nothing, and leave the desk only when it is full', () => {
  const desk = deskFor(case104, []);
  const decor = lampAndPlant(desk, [case104]);
  const bare = smallThings(desk, [case104], decor);
  assert.ok(bare.cactus!.onDesk && bare.headphones!.onDesk);
  // Devices are put down right of the case; nothing of the decor is in their way there.
  assert.ok(bare.headphones!.x < case104.minX);
  const device = rect(200, 120, bare.cactus!.x, bare.cactus!.z);
  assert.notDeepEqual(smallThings(desk, [case104, device], decor).cactus, bare.cactus!);
  const full = smallThings(desk, [desk], decor);
  assert.ok(!full.cactus!.onDesk && !full.headphones!.onDesk);
});

test('what of the studio was put somewhere stays there, what was taken off is gone, and the rest keep clear', () => {
  const desk = deskFor(case104, []),
    onCactus = { x: desk.minX + 640, z: desk.minZ + 120 },
    set = { plant: onCactus, lamp: 'off' as const },
    decor = lampAndPlant(desk, [case104], set),
    { cactus } = smallThings(desk, [case104], decor, 0, set);
  assert.deepEqual(decor, { plant: { ...onCactus, onDesk: true }, lamp: null });
  assert.ok(Math.hypot(cactus!.x - onCactus.x, cactus!.z - onCactus.z) > 100);
});
