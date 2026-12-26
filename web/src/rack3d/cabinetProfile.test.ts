import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LAKE_BUILT } from '../model/libraryCases.ts';
import type { Project } from '../generated/contracts.ts';
import { HP_MM } from '../generated/contracts.ts';
import { createCaseKit } from './body/kit.ts';
import { MOUNTING_RAIL_HEIGHT_MM } from './body/lake.ts';
import { buildCabinet } from './cabinet.ts';
import type { ProfilePoint } from './cabinetProfile.ts';

const banks = LAKE_BUILT.banks;
const project = { case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project;

function containsSidePoint(outline: readonly ProfilePoint[], point: ProfilePoint): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!,
      b = outline[j]!;
    const cross = (point.y - a.y) * (b.z - a.z) - (point.z - a.z) * (b.y - a.y);
    if (
      Math.abs(cross) < 1e-2 &&
      point.y >= Math.min(a.y, b.y) - 1e-3 &&
      point.y <= Math.max(a.y, b.y) + 1e-3 &&
      point.z >= Math.min(a.z, b.z) - 1e-3 &&
      point.z <= Math.max(a.z, b.z) + 1e-3
    )
      return true;
    if (a.z > point.z !== b.z > point.z && point.y < ((b.y - a.y) * (point.z - a.z)) / (b.z - a.z) + a.y)
      inside = !inside;
  }
  return inside;
}

test('connected 2/1/2 case keeps exact bank transforms and all fitting rail targets', () => {
  const built = buildCabinet(project, createCaseKit());
  assert.equal(built.bankGroups.size, 3);
  banks.forEach(bank => {
    const group = built.bankGroups.get(bank.id)!;
    assert.deepEqual(group.position.toArray(), [bank.xMm, bank.yMm, bank.zMm]);
    assert.equal(group.rotation.x, -THREE.MathUtils.degToRad(bank.tiltDeg));
  });
  const rails: THREE.Mesh[] = [];
  built.object.traverse(child => {
    if (child instanceof THREE.Mesh && child.userData.role === 'rail') rails.push(child);
  });
  assert.equal(rails.length, 10);
  assert.deepEqual(
    new Set(rails.filter(rail => rail.name.startsWith('case-rail:')).map(rail => rail.userData.rowId)),
    new Set(['row-1', 'row-2', 'row-3', 'row-4', 'row-5']),
  );
  assert.equal(MOUNTING_RAIL_HEIGHT_MM, 5);
  built.object.updateMatrixWorld(true);
  built.object.traverse(child => {
    if (!(child instanceof THREE.Mesh) || !child.name.startsWith('cabinet-back:')) return;
    const bankId = child.userData.bankId as string;
    const bank = banks.find(candidate => candidate.id === bankId)!;
    const bankGroup = built.bankGroups.get(bankId)!;
    const rows = project.case.rows.filter(row => row.bankId === bankId);
    const height = Math.max(...rows.map(row => row.offsetMm + row.pitchMm));
    const halfWidth = (Math.max(...rows.map(row => row.capacityHp)) * HP_MM) / 2;
    const positions = child.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const worldPoint = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld);
      const bankPoint = bankGroup.worldToLocal(worldPoint.clone());
      assert.ok(bankPoint.y >= -height - 1e-4, `${bank.id} rear shell extends below its physical row span`);
      assert.ok(
        bankPoint.x >= -halfWidth - 14 - 1e-4 && bankPoint.x <= halfWidth + 14 + 1e-4,
        `${bank.id} rear shell escapes the cheek width`,
      );
      assert.ok(
        built.outlines.some(({ points }) => containsSidePoint(points, { y: worldPoint.y, z: worldPoint.z })),
        `${bank.id} rear shell vertex lies outside every cheek outline`,
      );
    }
  });
  const cheeks: THREE.Mesh[] = [];
  built.object.traverse(child => {
    if (child instanceof THREE.Mesh && child.name.startsWith('cabinet-cheek:')) cheeks.push(child);
  });
  assert.equal(cheeks.length, 2);
  for (const bank of banks) assert.ok(cheeks.every(cheek => cheek.name.includes(bank.id)));
  for (const { points } of built.outlines) {
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!,
        b = points[(i + 1) % points.length]!;
      assert.ok(Math.hypot(a.y - b.y, a.z - b.z) > 1e-4, 'a cheek outline has a degenerate or retraced edge');
    }
    assert.ok(
      points.some((a, i) => {
        const b = points[(i + 1) % points.length]!;
        return Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.z - b.z) > 1;
      }),
      'a cheek outline has no level full-depth underside',
    );
  }
});
