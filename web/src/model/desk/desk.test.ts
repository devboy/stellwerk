import assert from 'node:assert/strict';
import test from 'node:test';
import { createCaseKit } from '../../rack3d/body/kit.ts';
import { buildCabinet } from '../../rack3d/cabinet.ts';
import { DESK_LIMITS, type Case, type Project } from '../../generated/contracts.ts';
import { foldCase } from '../foldCase.ts';
import { LAKE_BUILT } from '../libraryCases.ts';
import { travelCase } from '../travelCase.ts';
import { lampAndPlant, speakerPlaces } from './decor.ts';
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

test('a new thing goes right of the case, then left, then behind or in front', () => {
  const standing = [cornersOf(case104)],
    large = { width: 600, depth: 300 };
  const place = () => {
    const next = freePlace(large, standing)!;
    assert.ok(standing.every(other => fits(outlineAt(large, next), other)));
    standing.push(outlineAt(large, next));
    return next;
  };
  const [first, second, third, fourth] = [place(), place(), place(), place()];
  assert.ok(first.x > case104.maxX && first.x % 25 === 0 && first.z % 25 === 0);
  assert.ok(second.x > first.x);
  // The largest desk has no room for a third one on the right, and none for a second one on the left.
  assert.ok(third.x < case104.minX);
  assert.ok(fourth.z < case104.minZ || fourth.z > case104.maxZ);
});

test('a desk with no room left offers no place', () => {
  const full = [cornersOf(case104), cornersOf(rect(3200, 1400, 0, 900))];
  assert.equal(freePlace({ width: 1800, depth: 1300 }, full), null);
});

test('one thing gets the desk it always had', () => {
  const wide = deskFor(rect(950, 433, 0, 50), []);
  near(wide.maxX - wide.minX, 950 + 1300);
  const desk = deskFor(case104, []);
  near(desk.maxX - desk.minX, 2000);
  near(desk.maxZ - desk.minZ, 900);
  near(desk.minZ, case104.minZ - 130);
});

test('the desk grows in steps on the side that needs it, up to the largest', () => {
  const alone = deskFor(case104, []),
    grown = deskFor(case104, [rect(340, 184, 900)]);
  assert.equal(grown.minX, alone.minX);
  // 900 + 170 + 150 reaches 220 beyond 1000.
  assert.equal(grown.maxX, 1300);
  const far = [rect(340, 184, 3000)];
  assert.ok(!fitsDesk(case104, far));
  const most = deskFor(case104, far);
  assert.equal(most.maxX - most.minX, DESK_LIMITS.widthMm.max);
});

test('lamp and plant leave a corner that is taken, and the desk if both are', () => {
  const desk = deskFor(case104, []),
    free = lampAndPlant(desk, [case104]);
  assert.ok(free.lamp.onDesk && free.plant.onDesk && free.lamp.x < 0 && free.plant.x < 0);
  const left = rect(500, 300, desk.minX + 250, desk.minZ + 150),
    moved = lampAndPlant(desk, [case104, left]);
  assert.ok(moved.lamp.onDesk && moved.plant.onDesk && moved.lamp.x > 0 && moved.plant.x > 0);
  const right = rect(500, 300, desk.maxX - 250, desk.minZ + 150),
    gone = lampAndPlant(desk, [case104, left, right]);
  for (const place of [gone.lamp, gone.plant]) assert.ok(!place.onDesk && (place.x < desk.minX || place.x > desk.maxX));
});

test('speakers move out with what stands on the desk', () => {
  const desk = deskFor(case104, []);
  assert.deepEqual(
    speakerPlaces(desk, [case104]).map(({ x }) => x),
    [-700, 700],
  );
  const [left, right] = speakerPlaces(desk, [case104, rect(340, 184, 900)]);
  assert.ok(right!.x > rectAround(cornersOf(rect(340, 184, 900))).maxX);
  assert.equal(left!.x, -right!.x);
});
