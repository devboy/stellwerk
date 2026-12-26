import * as THREE from 'three';
import type { Bank, Case, Project, Row } from '../generated/contracts.ts';
import { HP_MM } from '../generated/contracts.ts';
import { bodyOf } from './body/bodies.ts';
import type { CaseKit } from './body/kit.ts';
import type { ProfilePoint } from './cabinetProfile.ts';
import { panelHeightOf } from '../model/rowFormat.ts';
import { standard } from './surfaceMaterial.ts';

const EXTRUSION_HEIGHT_MM = 9.5;
const CAVITY_WALL_MM = 2;

export type CabinetOutline = { points: ProfilePoint[]; minX: number; maxX: number };
export type Cabinet = {
  object: THREE.Group;
  bankGroups: Map<string, THREE.Group>;
  bankLeftOffsets: Map<string, number>;
  bounds: THREE.Box3;
  /** Solid side silhouettes in world Y/Z, for anything that has to stay outside the case. */
  outlines: CabinetOutline[];
  dispose(): void;
};

/** A mounting plane with its rails and the dark room behind them; a body builds around it. */
export type BankMount = {
  bank: Bank;
  rows: Row[];
  group: THREE.Group;
  width: number;
  left: number;
  height: number;
  depth: number;
};

/** What makes one kind of case: everything around the banks. */
export type CaseBody = {
  /** How far the room behind a bank reaches. */
  depth(bank: Bank): number;
  /** Adds the enclosure around the mounted banks and returns its solid side silhouettes. */
  build(input: { case: Case; mounts: readonly BankMount[]; object: THREE.Group; kit: CaseKit }): CabinetOutline[];
  /** What a view of the case has to show. */
  bounds(of: Case): THREE.Box3;
  /** For a case that lies low: how far from above it has to be seen at least, in radians. */
  lookDown?: number;
};

/** Rail face with one threaded hole per HP, repeated once per unit of u. */
function railMaterial() {
  const width = 32,
    height = 60;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const hole =
        Math.hypot(
          ((x + 0.5) / width) * HP_MM - HP_MM / 2,
          ((y + 0.5) / height) * EXTRUSION_HEIGHT_MM - EXTRUSION_HEIGHT_MM / 2,
        ) < 1.25;
      const value = hole ? 10 : 205;
      data.set([value, value, value, 255], (y * width + x) * 4);
    }
  const map = new THREE.DataTexture(data, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return standard({ map, metalness: 0.85, roughness: 0.36 });
}

/** Turns a closed shape to be seen from within. Drawing its back faces instead would take a shader of its own. */
function insideOut(geometry: THREE.BufferGeometry) {
  const index = geometry.getIndex()!,
    normal = geometry.getAttribute('normal');
  for (let at = 0; at < index.count; at += 3) {
    const second = index.getX(at + 1);
    index.setX(at + 1, index.getX(at + 2));
    index.setX(at + 2, second);
  }
  for (let at = 0; at < normal.count; at += 1) normal.setXYZ(at, -normal.getX(at), -normal.getY(at), -normal.getZ(at));
  return geometry;
}

function mountBank(bank: Bank, rows: Row[], depth: number, kit: CaseKit): BankMount {
  const width = Math.max(...rows.map(row => row.capacityHp)) * HP_MM,
    left = -width / 2;
  const height = Math.max(...rows.map(row => row.offsetMm + row.pitchMm));
  const group = new THREE.Group();
  group.name = `case-bank:${bank.id}`;
  group.position.set(bank.xMm, bank.yMm, bank.zMm);
  group.rotation.x = -THREE.MathUtils.degToRad(bank.tiltDeg);

  const cavity = kit.material('cavity', () => standard({ color: 0x0c0d0e, metalness: 0, roughness: 0.92 }));
  const open = kit.material('open', () => new THREE.MeshBasicMaterial({ visible: false }));
  const interior = new THREE.Mesh(
    insideOut(new THREE.BoxGeometry(width, height - CAVITY_WALL_MM * 2, depth - CAVITY_WALL_MM)),
    [cavity, cavity, cavity, cavity, open, cavity],
  );
  interior.position.set(0, -height / 2, -(depth - CAVITY_WALL_MM) / 2 - 6.9);
  interior.name = `cabinet-cavity:${bank.id}`;
  group.add(interior);

  const metal = kit.material('rail', railMaterial);
  for (const row of rows) {
    const rowWidth = row.capacityHp * HP_MM;
    const geometry = new THREE.BoxGeometry(rowWidth, EXTRUSION_HEIGHT_MM, 9);
    const uv = geometry.getAttribute('uv');
    for (let index = 0; index < uv.count; index += 1) uv.setX(index, uv.getX(index) * row.capacityHp);
    for (const y of [
      -row.offsetMm - EXTRUSION_HEIGHT_MM / 2 + 1.5,
      -row.offsetMm - panelHeightOf(row.format) + EXTRUSION_HEIGHT_MM / 2 - 1.5,
    ]) {
      const extrusion = new THREE.Mesh(geometry, metal);
      extrusion.position.set(left + rowWidth / 2, y, -4.8);
      extrusion.name = `case-extrusion:${row.id}`;
      group.add(extrusion);
    }
  }
  return { bank, rows, group, width, left, height, depth };
}

/** Builds the case around the existing bank mounting planes; bank transforms are kept intact. */
export function buildCabinet(project: Pick<Project, 'case'>, kit: CaseKit): Cabinet {
  const object = new THREE.Group();
  object.name = 'cabinet-assembly';
  const body = bodyOf(project.case);
  const mounts = project.case.banks.flatMap(bank => {
    const rows = project.case.rows.filter(row => row.bankId === bank.id);
    return rows.length ? [mountBank(bank, rows, body.depth(bank), kit)] : [];
  });
  for (const { group } of mounts) object.add(group);
  const outlines = body.build({ case: project.case, mounts, object, kit });

  const geometries = new Set<THREE.BufferGeometry>();
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    child.receiveShadow = true;
    child.castShadow = child.userData.casts !== false;
    if (!kit.keeps(child.geometry)) geometries.add(child.geometry);
  });
  object.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(object);
  return {
    object,
    bankGroups: new Map(mounts.map(({ bank, group }) => [bank.id, group])),
    bankLeftOffsets: new Map(mounts.map(({ bank, left }) => [bank.id, left])),
    bounds,
    outlines,
    dispose: () => geometries.forEach(geometry => geometry.dispose()),
  };
}

/** Where the front of the case is at this height; far behind everything where there is no case. */
export const caseFrontAt = ({ outlines }: Pick<Cabinet, 'outlines'>, y: number) =>
  Math.max(
    ...outlines.flatMap(({ points }) =>
      points.flatMap((a, index) => {
        const b = points[(index + 1) % points.length]!;
        return a.y > y === b.y > y ? [] : [a.z + ((b.z - a.z) * (y - a.y)) / (b.y - a.y)];
      }),
    ),
  );
