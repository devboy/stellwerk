import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HP_MM, type Bank, type Case } from '../../generated/contracts.ts';
import type { BankMount, CabinetOutline, CaseBody } from '../cabinet.ts';
import type { ProfilePoint } from '../cabinetProfile.ts';
import { millimetreUVs } from '../scenery/sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { createFittings, type Fittings } from './fittings.ts';
import { CAVITY_CLEAR_MM, type CaseKit } from './kit.ts';
import { BEVEL_MM, boardGeometry, CHEEK_MM, cheekGeometry } from './lakeCheek.ts';
import { addFoot, backCurve, footShape, waistReach } from './lakeFoot.ts';
import { cornerGuard, mainsSocket, toggleLatch, type LakeFinishes } from './lakeParts.ts';
import { laminateGrain } from './laminate.ts';

/**
 * The body of the Case From Lake 15U: cheeks in grey laminate swept around the banks as they stand, with rounded edges,
 * the seams where its parts close, black guards over the corners, latches across the seams and the mains socket.
 */

export const MOUNTING_RAIL_HEIGHT_MM = 5;

const SKIN_MM = 1.5;
/** How far the back of the skin, and the end of a cheek, stand behind the room a bank has for its modules. */
const SKIN_BEHIND_MM = 7,
  CHEEK_BEHIND_MM = 11;
const SEAM = { width: 1.3, depth: 0.5 };
const LATCH_BELOW_RIM_MM = 11;
/** The boards the outer rails are fixed to, at the top of the case and along its front, and how far they reach forward. */
const WALL_MM = 12,
  RIM_MM = 1;

/** How much board closes a bank above its first row and below its last one: only where the case ends there. */
type Walls = { above: number; below: number };
const wallsOf = (bank: Bank, top: Bank | undefined): Walls => ({
  above: bank.id === top?.id ? WALL_MM : 0,
  below: bank.tiltDeg === 90 ? WALL_MM : 0,
});
const topBank = (banks: readonly Bank[]) =>
  banks.reduce<Bank | undefined>((top, bank) => (!top || bank.yMm > top.yMm ? bank : top), undefined);

type Finishes = LakeFinishes &
  Record<'shell' | 'edge' | 'groove' | 'handle', THREE.Material> & { cheek: THREE.Material[] };

function finishesOf(kit: CaseKit): Finishes {
  const finish = (name: string, parameters: THREE.MeshStandardMaterialParameters) =>
    kit.material(`lake-${name}`, () => standard(parameters));
  /** Grey laminate; `glow` stands for the light the walls throw back at the ends of the case, which face no lamp. */
  const laminate = (name: string, color: number, glow: number) =>
    kit.material(`lake-${name}`, () =>
      standard({
        color,
        emissive: color,
        emissiveIntensity: glow,
        metalness: 0.05,
        roughness: 0.52,
        normalMap: laminateGrain(),
        normalScale: new THREE.Vector2(0.45, 0.45),
      }),
    );
  return {
    shell: laminate('shell', 0x5d6163, 0),
    cheek: [laminate('cheek', 0x5d6163, 0.36), laminate('cheek-edge', 0x8b9195, 0.45)],
    edge: finish('edge', { color: 0x43474a, metalness: 0.35, roughness: 0.46 }),
    groove: finish('groove', { color: 0x121314, metalness: 0.2, roughness: 0.75 }),
    black: finish('black', { color: 0x111213, metalness: 0.25, roughness: 0.42 }),
    brass: finish('brass', { color: 0xb59456, metalness: 1, roughness: 0.34 }),
    handle: finish('handle', { color: 0x141617, metalness: 0.1, roughness: 0.7 }),
  };
}

/** A carry handle: two feet and a grip, standing up from its mounting face. */
function buildHandle(material: THREE.Material) {
  const handle = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(6, 112, 6, 14), material);
  grip.rotation.z = Math.PI / 2;
  grip.position.y = 25;
  handle.add(grip);
  for (const x of [-54, 54]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(5, 7.5, 25, 14), material);
    post.position.set(x, 12.5, 0);
    handle.add(post);
  }
  return handle;
}

function panel(
  size: [number, number, number],
  position: [number, number, number],
  material: THREE.Material,
  radius: number,
) {
  const mesh = new THREE.Mesh(millimetreUVs(new RoundedBoxGeometry(...size, 2, radius)), material);
  mesh.position.set(...position);
  return mesh;
}

export type SideProfile = {
  bankId: string;
  bankY: number;
  tiltDeg: number;
  x: number;
  /** How far behind its panels the end of this bank reaches. */
  behind: number;
  front: ProfilePoint[];
  rear: ProfilePoint[];
};

/** The two side silhouettes of one bank in world Y/Z. */
function sideProfilesOf({ bank, group, left, height, depth }: BankMount, walls: Walls): SideProfile[] {
  group.updateMatrix();
  const top = walls.above,
    bottom = -height - walls.below;
  const sideLocalX = left - CAVITY_CLEAR_MM - CHEEK_MM / 2;
  return [1, -1].map(side => {
    const transformed = [
      new THREE.Vector3(sideLocalX * side, top, RIM_MM),
      new THREE.Vector3(sideLocalX * side, bottom, RIM_MM),
      new THREE.Vector3(sideLocalX * side, top, -depth - CHEEK_BEHIND_MM),
      new THREE.Vector3(sideLocalX * side, bottom, -depth - CHEEK_BEHIND_MM),
    ].map(point => point.applyMatrix4(group.matrix));
    return {
      bankId: bank.id,
      bankY: bank.yMm,
      tiltDeg: bank.tiltDeg,
      x: bank.xMm + sideLocalX * side,
      behind: depth + CHEEK_BEHIND_MM,
      front: transformed.slice(0, 2).map(point => ({ y: point.y, z: point.z })),
      rear: transformed.slice(2).map(point => ({ y: point.y, z: point.z })),
    };
  });
}

/**
 * The skin of one bank behind its panels, its lid's seam, and the screws that hold it to the cheeks. `cut` is how far
 * down the skin begins where the cheeks curve away from the corner behind it.
 */
function furnishBank(mount: BankMount, cut: number, walls: Walls, fittings: Fittings, finishes: Finishes) {
  const { bank, rows, group, width, left, height, depth } = mount;
  const skin = (name: string, size: [number, number, number], position: [number, number, number]) => {
    const part = panel(size, position, finishes.shell, 0.9);
    part.name = `cabinet-${name}:${bank.id}`;
    part.userData = { kind: 'cabinet-structure', role: 'rear', bankId: bank.id };
    group.add(part);
  };
  const middle = -depth / 2 - 7,
    // From one cheek to the other, ending on their inner faces.
    across = width + CAVITY_CLEAR_MM * 2;
  skin('back', [across, height - cut, SKIN_MM], [0, -(height + cut) / 2, -depth - SKIN_BEHIND_MM + SKIN_MM / 2]);
  // Where the case ends at a rail, a board carries it, up to the rim; elsewhere only the skin parts two banks.
  const reach = depth + SKIN_BEHIND_MM + RIM_MM,
    centre = RIM_MM - reach / 2;
  if (walls.above) skin('wall', [across, walls.above, reach], [0, walls.above / 2, centre]);
  else skin('back', [across, SKIN_MM, depth - cut], [0, -SKIN_MM / 2, middle + cut / 2]);
  if (walls.below) skin('wall', [across, walls.below, reach], [0, -height - walls.below / 2, centre]);
  else skin('back', [across, SKIN_MM, depth], [0, -height + SKIN_MM / 2, middle]);

  for (const x of [left - CHEEK_MM, -left + CHEEK_MM]) {
    for (const y of [-12, -height + 12]) {
      fittings.put(
        'side-screw',
        () => new THREE.CylinderGeometry(1.9, 2.1, 1.2, 14).rotateZ(Math.PI / 2),
        finishes.brass,
        new THREE.Vector3(x, y, middle),
        undefined,
        false,
      );
    }
  }

  // Continuous perimeter rails connect adjacent rows without placing bars over their faces.
  for (const row of rows) {
    const y = -row.offsetMm - row.pitchMm;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(width + 4, MOUNTING_RAIL_HEIGHT_MM, 8), finishes.edge);
    rail.position.set(0, y, -6);
    rail.name = `case-rail:${row.id}`;
    rail.userData = { kind: 'cabinet-structure', role: 'rail', bankId: bank.id, rowId: row.id };
    group.add(rail);
    const groove = new THREE.Mesh(new THREE.BoxGeometry(width - 26, 0.9, 0.7), finishes.groove);
    groove.position.set(0, y, -1.95);
    groove.userData = { kind: 'cabinet-structure', role: 'rail', bankId: bank.id, rowId: row.id };
    group.add(groove);
    for (const x of [left + 9, -left - 9]) {
      fittings.put(
        'rail-screw',
        () => new THREE.CylinderGeometry(1.65, 1.65, 0.8, 12).rotateX(Math.PI / 2),
        finishes.brass,
        new THREE.Vector3(x, y - 2.5, -2.5),
        undefined,
        false,
      );
    }
  }
}

/** Where the skin of a bank has its lower or upper end, in world Y/Z. */
function skinEnd({ group, depth }: BankMount, y: number): ProfilePoint {
  group.updateMatrix();
  const at = new THREE.Vector3(0, y, -depth - SKIN_BEHIND_MM).applyMatrix4(group.matrix);
  return { y: at.y, z: at.z };
}

/** A latch on the end of a bank, just below the open rim where the other half of the case will close onto it. */
function rimLatch({ left, height }: BankMount, side: 1 | -1, fittings: Fittings, finishes: Finishes) {
  toggleLatch(
    fittings,
    finishes,
    new THREE.Vector3(side * (CHEEK_MM - left), -height / 2, -LATCH_BELOW_RIM_MM),
    new THREE.Vector3(side, 0, 0),
    new THREE.Vector3(0, side, 0),
  );
}

/** The wedges between the backs of adjoining banks, closed by boards that follow the outline of the cheeks. */
function closeBack(mounts: readonly BankMount[], object: THREE.Group, finishes: Finishes) {
  const down = [...mounts].sort((a, b) => b.bank.yMm - a.bank.yMm);
  down.slice(1).forEach((below, index) => {
    const above = down[index]!,
      waist = below.bank.tiltDeg > 0 && below.bank.tiltDeg < 90 && above.bank.tiltDeg === 0;
    const from = skinEnd(above, -above.height),
      to = skinEnd(below, waist ? -waistReach(below.height) : 0);
    // The angled part is the deeper one: the back steps out to its depth, and comes down to it in a curve.
    const path = waist ? backCurve(from, skinEnd(below, 0), to, below.depth + SKIN_BEHIND_MM) : [from, to];
    const width = Math.max(above.width, below.width) + CAVITY_CLEAR_MM * 2;
    const board = new THREE.Mesh(boardGeometry(path, SKIN_MM, width), finishes.shell);
    board.name = `cabinet-back:${below.bank.id}`;
    board.userData = { kind: 'cabinet-structure', role: 'rear', bankId: below.bank.id };
    object.add(board);
  });
}

/** Side profiles whose ends meet belong to one cheek. */
function connected(profiles: readonly SideProfile[]): SideProfile[][] {
  const pending = [...profiles],
    components: SideProfile[][] = [];
  while (pending.length) {
    const component = [pending.pop()!];
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (let i = pending.length - 1; i >= 0; i--) {
        const candidate = pending[i]!;
        const near = component.some(item => {
          if (Math.abs(item.x - candidate.x) > 20) return false;
          const a = [...item.front, ...item.rear],
            b = [...candidate.front, ...candidate.rear];
          return a.some(point => b.some(other => Math.hypot(point.y - other.y, point.z - other.z) <= 8));
        });
        if (near) {
          component.push(pending.splice(i, 1)[0]!);
          expanded = true;
        }
      }
    }
    components.push(component);
  }
  return components;
}

/** From the highest bank down, each followed by the one that begins nearest to where it ends. */
function chained(members: readonly SideProfile[]): SideProfile[] {
  const remaining = [...members];
  const firstIndex = remaining.reduce(
    (best, item, index, items) => (item.bankY > items[best]!.bankY ? index : best),
    0,
  );
  const ordered = [remaining.splice(firstIndex, 1)[0]!];
  while (remaining.length) {
    const endpoint = ordered[ordered.length - 1]!.front[1]!;
    let nearestIndex = 0;
    let nearestDistance = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i]!;
      const distance = candidate.front.reduce(
        (best, point) => Math.min(best, Math.hypot(point.y - endpoint.y, point.z - endpoint.z)),
        Infinity,
      );
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = i;
      }
    }
    ordered.push(remaining.splice(nearestIndex, 1)[0]!);
  }
  return ordered;
}

/**
 * The cheeks, swept after all bank planes are known so that each mounting surface stays intact, with the seams where one
 * bank closes against the next and guards over the corners.
 */
function addCheeks(
  object: THREE.Group,
  profiles: readonly SideProfile[],
  fittings: Fittings,
  finishes: Finishes,
): CabinetOutline[] {
  const outlines: CabinetOutline[] = [];
  for (const component of connected(profiles)) {
    for (const side of [-1, 1]) {
      const members = component.filter(item => Math.sign(item.x) === side);
      if (!members.length) continue;
      const x = members.reduce((sum, item) => sum + item.x, 0) / members.length;
      const ordered = chained(members);
      const front = ordered.flatMap(item => item.front);
      const rear = ordered
        .slice()
        .reverse()
        .flatMap(item => [...item.rear].reverse());
      const toe = front[front.length - 1]!;
      const undersideY = Math.min(...rear.map(point => point.y));
      const foot = footShape(ordered, rear, undersideY);
      // Where the underside is the toe itself, or two banks meet exactly, a point would come twice.
      const outline = [...front, { y: undersideY, z: toe.z }, ...(foot?.cheekRear ?? rear)].filter(
        (point, index, all) => {
          const before = all[(index + all.length - 1) % all.length]!;
          return Math.hypot(point.y - before.y, point.z - before.z) > 1e-3;
        },
      );
      const cheek = new THREE.Mesh(cheekGeometry(outline, x), finishes.cheek);
      cheek.name = `cabinet-cheek:${members.map(item => item.bankId).join('+')}`;
      cheek.userData = { kind: 'cabinet-structure', role: 'side', bankId: members[0]!.bankId };
      object.add(cheek);
      if (side === 1) outlines.push({ points: outline, minX: -x - CHEEK_MM / 2, maxX: x + CHEEK_MM / 2 });

      const outer = x + (side * CHEEK_MM) / 2;
      if (foot) {
        addFoot(object, fittings, finishes, foot, { x, side, bankId: members[0]!.bankId });
        if (side === 1) outlines.push({ points: foot.outline, minX: -x - CHEEK_MM / 2, maxX: x + CHEEK_MM / 2 });
      }
      // Each bank but the lowest closes against the one below along its lower edge.
      for (const bank of ordered.slice(0, -1)) {
        const from = bank.front[1]!,
          to = bank.rear[1]!,
          along = new THREE.Vector3(0, to.y - from.y, to.z - from.z);
        const length = along.length(),
          at = new THREE.Vector3(outer, (from.y + to.y) / 2, (from.z + to.z) / 2);
        along.divideScalar(length);
        const seam = panel(
          [SEAM.depth, SEAM.width, length - BEVEL_MM * 2],
          [at.x + side * (SEAM.depth / 2 - 0.1), at.y, at.z],
          finishes.groove,
          0.2,
        );
        seam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), along);
        object.add(seam);
        // The cable holder is screwed to the upper part of the left cheek, where a latch would be in its way.
        if (side === 1 || bank !== ordered[0])
          toggleLatch(fittings, finishes, at, new THREE.Vector3(side, 0, 0), along.multiplyScalar(side));
      }
      // The upper front corner is the rim the case closes along, which has no guard.
      const rearTop = rear[rear.length - 1]!;
      for (const [y, z, up, ahead] of [
        [rearTop.y, rearTop.z, 1, -1],
        [toe.y, toe.z, 1, 1],
        [undersideY, toe.z, -1, 1],
      ] as const) {
        cornerGuard(fittings, finishes, new THREE.Vector3(outer, y, z), new THREE.Vector3(side, up, ahead));
      }
    }
  }
  return outlines;
}

/** Bounds of the mounting planes and the walls behind them, without anything standing around the case. */
function mountingBounds({ banks, rows }: Case): THREE.Box3 {
  const bounds = new THREE.Box3();
  for (const row of rows) {
    const bank = banks.find(item => item.id === row.bankId);
    if (!bank) continue;
    const rotation = new THREE.Euler(-THREE.MathUtils.degToRad(bank.tiltDeg), 0, 0);
    const offset = new THREE.Vector3(bank.xMm, bank.yMm, bank.zMm);
    const width = Math.max(...rows.filter(item => item.bankId === bank.id).map(item => item.capacityHp)) * HP_MM;
    const walls = wallsOf(bank, topBank(banks));
    for (const x of [-width / 2, -width / 2 + row.capacityHp * HP_MM])
      for (const y of [-row.offsetMm + (row.offsetMm ? 0 : walls.above), -row.offsetMm - row.pitchMm - walls.below])
        for (const z of [-bank.wallDepthMm - 10, 8]) {
          bounds.expandByPoint(new THREE.Vector3(x, y, z).applyEuler(rotation).add(offset));
        }
  }
  return bounds;
}

export const lakeBody: CaseBody = {
  depth: bank => Math.max(28, bank.wallDepthMm),
  build({ case: { banks }, mounts, object, kit }) {
    const finishes = finishesOf(kit),
      fittings = createFittings(kit);
    const handleBank = topBank(banks);
    const footed = banks.some(bank => bank.tiltDeg === 0);
    for (const mount of mounts) {
      const own = createFittings(kit),
        { tiltDeg } = mount.bank;
      const cut = footed && tiltDeg > 0 && tiltDeg < 90 ? waistReach(mount.height) : 0;
      furnishBank(mount, cut, wallsOf(mount.bank, handleBank), own, finishes);
      // The flat part closes onto the upright one: latches on both ends of the one, and on the free end of the other.
      if (mount.bank.tiltDeg === 90) {
        for (const side of [-1, 1] as const) rimLatch(mount, side, own, finishes);
        mainsSocket(
          own,
          finishes,
          new THREE.Vector3(CHEEK_MM - mount.left, -mount.height * 0.72, -mount.depth / 2 - 7),
        );
      }
      // The cable holder hangs on the left end of the upright part.
      if (mount.bank.id === handleBank?.id) rimLatch(mount, 1, own, finishes);
      mount.group.add(...own.meshes());
      // The photo shows a carry handle on the upper lid; this decorative detail is not a measurement.
      if (mount.bank.id !== handleBank?.id) continue;
      const handle = buildHandle(finishes.handle);
      handle.position.set(0, -36, -mount.depth - SKIN_BEHIND_MM);
      handle.rotation.x = -Math.PI / 2;
      handle.name = `case-handle-detail:${mount.bank.id}`;
      handle.traverse(part => {
        part.userData = { kind: 'cabinet-structure', role: 'rear', bankId: mount.bank.id };
      });
      mount.group.add(handle);
    }
    closeBack(mounts, object, finishes);
    const profiles = mounts.flatMap(mount => sideProfilesOf(mount, wallsOf(mount.bank, handleBank)));
    const outlines = addCheeks(object, profiles, fittings, finishes);
    if (fittings.meshes().length) object.add(...fittings.meshes());
    return outlines;
  },
  bounds: mountingBounds,
};
