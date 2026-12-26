import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Case, Project } from '../../generated/contracts.ts';
import { foldCase, HINGE, LOWER_BANK, UPPER_BANK } from '../../model/foldCase.ts';
import { buildCabinet } from '../cabinet.ts';
import { createCaseKit } from './kit.ts';

test('turned down about its hinge, the upper half of a folding case covers the lower one exactly', () => {
  for (const [hp, rows, angle] of [
    [84, 1, 60],
    [104, 2, 80],
    [168, 3, 90],
  ] as const) {
    const of = { body: 'fold', ...foldCase({ hp, rows, angle }) } as Case;
    const { object } = buildCabinet({ case: of } as Project, createCaseKit());
    const hinge = new THREE.Vector3(0, HINGE.y, HINGE.z);
    // Open, the upper half stands at its angle; shut, it lies face down towards the front.
    const shut = new THREE.Matrix4()
      .makeTranslation(hinge)
      .multiply(new THREE.Matrix4().makeRotationX(((180 - angle) * Math.PI) / 180))
      .multiply(new THREE.Matrix4().makeTranslation(hinge.clone().negate()));
    const boundsOf = (bankId: string, turn: THREE.Matrix4) => {
      const half = object.getObjectByName(`fold-half:${bankId}`)!;
      const bounds = new THREE.Box3();
      half.traverse(child => {
        if (!(child instanceof THREE.Mesh) || child.name.startsWith('case-')) return;
        const positions = child.geometry.getAttribute('position');
        for (let index = 0; index < positions.count; index += 1)
          bounds.expandByPoint(
            new THREE.Vector3()
              .fromBufferAttribute(positions, index)
              .applyMatrix4(child.matrixWorld)
              .applyMatrix4(turn),
          );
      });
      return bounds;
    };
    const lower = boundsOf(LOWER_BANK, new THREE.Matrix4()),
      upper = boundsOf(UPPER_BANK, shut);
    const near = (a: number, b: number, what: string) =>
      assert.ok(Math.abs(a - b) < 0.05, `${what} at ${hp} HP, ${rows} rows, ${angle}°: ${a} and ${b}`);
    for (const axis of ['x', 'z'] as const) {
      near(upper.min[axis], lower.min[axis], `the ${axis} start`);
      near(upper.max[axis], lower.max[axis], `the ${axis} end`);
    }
    // Rim meets rim, and both boxes are as deep.
    near(upper.min.y, lower.max.y, 'the rims');
    near(upper.max.y - upper.min.y, lower.max.y - lower.min.y, 'the depth');
  }
});
