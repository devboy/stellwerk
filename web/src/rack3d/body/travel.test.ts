import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Case, Project } from '../../generated/contracts.ts';
import { travelCase, type TravelSize } from '../../model/travelCase.ts';
import { buildCabinet, caseFrontAt } from '../cabinet.ts';
import { createCaseKit } from './kit.ts';
import { travelShape } from './travelShape.ts';

const caseOf = (size: TravelSize): Case => ({
  body: 'travel',
  name: 'Travel case',
  placements: [],
  sourceNotes: [],
  geometryConfidence: 'generic',
  ...travelCase(size),
});
const extent = (size: TravelSize, part: 0 | 1) => {
  const points = travelShape(caseOf(size)).outlines[part]!;
  const range = (values: number[]) => Math.max(...values) - Math.min(...values);
  return {
    width: points.maxX - points.minX,
    height: range(points.points.map(({ y }) => y)),
    depth: range(points.points.map(({ z }) => z)),
  };
};
const near = (actual: number, wanted: number, within: number, what: string) =>
  assert.ok(Math.abs(actual - wanted) <= within, `${what} is ${actual.toFixed(1)} mm, not ${wanted}`);

test('the largest common case and its base have the measures of the real ones', () => {
  const upright = extent({ hp: 168, rows: 4, base: false }, 0);
  near(upright.width, 900, 5, 'upright width');
  // Without a base the outline reaches down to the desk, past its 12 mm feet.
  near(upright.height - 12, 620, 8, 'upright height');
  near(upright.depth, 160, 2, 'upright depth');
  const base = extent({ hp: 168, rows: 4, base: true }, 1);
  near(base.width, 930, 5, 'base width');
  near(base.depth, 420, 5, 'base depth');
  near(base.height, 215, 6, 'base height');
});

test('a smaller case keeps the thickness of its material and only gets narrower and lower', () => {
  const large = extent({ hp: 168, rows: 4, base: false }, 0),
    small = extent({ hp: 42, rows: 1, base: false }, 0);
  near(large.width - small.width, 126 * 5.08, 0.1, 'difference in width');
  near(large.height - small.height, 3 * 133.35, 0.1, 'difference in height');
  assert.equal(large.depth, small.depth);
});

test('the outline reaches from the desk over every row, lies behind the module faces and holds the room behind them', () => {
  const kit = createCaseKit();
  for (const size of [
    { hp: 42, rows: 1, base: false },
    { hp: 104, rows: 3, base: true },
    { hp: 208, rows: 6, base: true },
  ]) {
    const made = caseOf(size),
      cabinet = buildCabinet({ case: made } as Project, kit);
    cabinet.object.updateMatrixWorld(true);
    for (const row of made.rows) {
      const group = cabinet.bankGroups.get(row.bankId)!,
        halfRow = (row.capacityHp * 5.08) / 2;
      const middle = new THREE.Vector3(0, -row.offsetMm - 64.25, 0).applyMatrix4(group.matrixWorld);
      // Cables rest on the outline, so it has to meet the face of an upright row and never lie in front of one.
      if (made.banks.find(({ id }) => id === row.bankId)!.tiltDeg === 0)
        near(caseFrontAt(cabinet, middle.y), middle.z, 2, `front at ${row.label}`);
      assert.ok(
        cabinet.outlines.every(({ minX, maxX }) => minX < -halfRow && maxX > halfRow),
        `${row.label} reaches past the sides`,
      );
    }
    near(cabinet.bounds.min.y, 0, 0.1, 'the underside of the feet');
    const solid = new THREE.Box3();
    for (const { points, minX, maxX } of cabinet.outlines)
      for (const { y, z } of points)
        solid.expandByPoint(new THREE.Vector3(minX, y, z)).expandByPoint(new THREE.Vector3(maxX, y, z));
    cabinet.object.traverse(child => {
      if (!(child instanceof THREE.Mesh) || !child.name.startsWith('cabinet-cavity:')) return;
      assert.ok(
        solid.clone().expandByScalar(0.5).containsBox(new THREE.Box3().setFromObject(child)),
        `${child.name} sticks out of the case`,
      );
    });
    cabinet.dispose();
  }
  kit.dispose();
});

test('a case whose banks are moved to the side moves as a whole', () => {
  const made = caseOf({ hp: 84, rows: 2, base: true });
  const moved = { ...made, banks: made.banks.map(bank => ({ ...bank, xMm: 50 })) };
  const before = travelShape(made).outlines,
    after = travelShape(moved).outlines;
  after.forEach(({ minX, maxX }, index) => {
    near(minX - before[index]!.minX, 50, 1e-6, 'left side');
    near(maxX - before[index]!.maxX, 50, 1e-6, 'right side');
  });
});
