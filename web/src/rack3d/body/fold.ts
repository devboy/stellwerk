import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HP_MM, type Case } from '../../generated/contracts.ts';
import { FOLD_DEPTH_MM, FOOT_MM, HALF, HINGE, LOWER_BANK, UPPER_BANK } from '../../model/foldCase.ts';
import type { BankMount, CabinetOutline, CaseBody } from '../cabinet.ts';
import type { ProfilePoint } from '../cabinetProfile.ts';
import { standard } from '../surfaceMaterial.ts';
import { board, caseLaminate, faceFrame, type Build } from './boards.ts';
import { createFittings, type Fittings } from './fittings.ts';
import { ballCorner, carryHandle, edge, foot, rivet, type FlightFinishes } from './flightParts.ts';
import { CAVITY_CLEAR_MM, type CaseKit } from './kit.ts';
import { mainsSocket } from './lakeParts.ts';

/**
 * The folding case: two equal boxes in black laminate with black edge angle and corners. Hinges join them at the back
 * of the lower one, which stands on feet with a handle at its front; a stay at each side holds the upper one up, and
 * latches close them onto each other.
 */

const WALL_MM = 18,
  BACK_BOARD_MM = 7.5;
/** How far in front of the lower half's end its handle and feet reach. */
const HANDLE_REACH_MM = 34;
const STAY = { width: 20, thickness: 3, knob: 10, out: 3.5 };
const HINGE_BARREL = { radius: 5.5, length: 62, at: 0.62 };
/** Where the catch of each side sits, as a part of the rows from the hinge; the latch of the upper half mirrors it. */
const LATCH_AT = 0.78;
const FOOT_INSET = 30;

type Finishes = FlightFinishes & { laminate: THREE.Material; side: THREE.Material; brass: THREE.Material };

function finishesOf(kit: CaseKit): Finishes {
  const finish = (name: string, parameters: THREE.MeshStandardMaterialParameters) =>
    kit.material(`fold-${name}`, () => standard(parameters));
  // The fittings of a flight case, all in black.
  return {
    aluminium: finish('edge', { color: 0x3c4043, metalness: 0.75, roughness: 0.38 }),
    chrome: finish('steel', { color: 0x6a6f73, metalness: 0.9, roughness: 0.34 }),
    well: finish('well', { color: 0x1c1e1f, metalness: 0.6, roughness: 0.5 }),
    rubber: finish('rubber', { color: 0x0e0f10, metalness: 0, roughness: 0.78 }),
    grip: finish('grip', { color: 0x151617, metalness: 0, roughness: 0.55 }),
    brass: finish('screw', { color: 0x8d9194, metalness: 1, roughness: 0.34 }),
    laminate: caseLaminate(kit, 'fold-laminate', 0),
    side: caseLaminate(kit, 'fold-side', 1.4),
  };
}

const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const AHEAD = point(0, 0, 1),
  BEHIND = point(0, 0, -1),
  ABOVE = point(0, 1, 0),
  BELOW = point(0, -1, 0);

/** The measures of a half in the coordinates of its bank: x across, y down the rows, z out of the panels. */
function halfOf({ width, height, depth }: Pick<BankMount, 'width' | 'height' | 'depth'>) {
  const inside = width / 2 + CAVITY_CLEAR_MM;
  return {
    inside,
    halfWidth: inside + WALL_MM,
    top: HALF.rim,
    bottom: -height - HALF.rim,
    front: HALF.front,
    back: -(depth + HALF.back),
  };
}

/** One half: the box around its rows. Both are this same box, which is what lets them close. */
function box(build: Build<Finishes>, mount: BankMount) {
  const { inside, halfWidth: hx, top, bottom, front, back } = halfOf(mount),
    { object, fittings, finishes } = build,
    { side, laminate } = finishes;
  // A box lists its faces right, left, top, bottom, front, back.
  const ends = [side, side, laminate, laminate, laminate, laminate];
  for (const at of [-1, 1] as const)
    board(build, at < 0 ? [-hx, -inside] : [inside, hx], [bottom, top], [back, front], 'fold-side', ends);
  board(build, [-inside, inside], [0, top], [back, front], 'fold-end');
  board(build, [-inside, inside], [bottom, -mount.height], [back, front], 'fold-end');
  board(build, [-inside, inside], [-mount.height, 0], [back, back + BACK_BOARD_MM], 'fold-back');

  for (const y of [top / 2, bottom + HALF.rim / 2]) {
    const count = Math.max(2, Math.round(inside / 130) + 1);
    for (let index = 0; index < count; index += 1)
      rivet(fittings, finishes, point((inside - 14) * ((index / (count - 1)) * 2 - 1), y, front), AHEAD);
  }
  faceFrame(build, hx, [bottom, top], front, AHEAD);
  faceFrame(build, hx, [bottom, top], back, BEHIND);
  for (const at of [-1, 1] as const) {
    const along = (y: number, from: number, to: number) => [point(at * hx, y, from), point(at * hx, y, to)];
    edge(object, fittings, finishes, {
      normal: ABOVE,
      path: at > 0 ? along(top, front, back) : along(top, back, front),
    });
    edge(object, fittings, finishes, {
      normal: BELOW,
      path: at > 0 ? along(bottom, back, front) : along(bottom, front, back),
    });
    for (const y of [bottom, top])
      for (const z of [back, front])
        ballCorner(fittings, finishes, point(at * hx, y, z), point(at, y === top ? 1 : -1, z === front ? 1 : -1));
  }
}

/** A part of a latch: a small rounded block. */
function block(
  fittings: Fittings,
  name: string,
  material: THREE.Material,
  [x, y, z]: [number, number, number],
  at: THREE.Vector3,
) {
  fittings.put(name, () => new RoundedBoxGeometry(x, y, z, 2, Math.min(x, y, z) * 0.35), material, at);
}

/**
 * The latches on the sides: a lever on the upper half whose hook reaches past its rim, and on the lower one, at the
 * place the lever comes down to, the catch for it.
 */
function latches(fittings: Fittings, finishes: Finishes, mount: BankMount) {
  const { halfWidth } = halfOf(mount),
    upper = mount.bank.id === UPPER_BANK,
    y = -mount.height * (upper ? 1 - LATCH_AT : LATCH_AT);
  for (const side of [-1, 1] as const) {
    const at = (out: number, z: number) => point(side * (halfWidth + HALF.edge + out), y, z);
    const screws = upper ? [-20, -6] : [-16, -3];
    if (upper) {
      block(fittings, 'latch-plate', finishes.aluminium, [2.6, 24, 24], at(0.6, -13));
      block(fittings, 'latch-lever', finishes.chrome, [3, 12, 28], at(3, 0));
      block(fittings, 'latch-hook', finishes.chrome, [4.5, 16, 3.4], at(3.2, 13));
    } else {
      block(fittings, 'catch-plate', finishes.aluminium, [2.6, 24, 20], at(0.6, -10));
      block(fittings, 'catch-bar', finishes.chrome, [4.5, 16, 4], at(3, -8));
    }
    for (const z of screws)
      for (const dy of [-8, 8]) {
        const head = at(2, z);
        head.y += dy;
        rivet(fittings, finishes, head, point(side, 0, 0));
      }
  }
}

/** A point of a half in the world. */
const worldOf = ({ group }: BankMount, x: number, y: number, z: number) => {
  group.updateMatrix();
  return point(x, y, z).applyMatrix4(group.matrix);
};

/** A flat bar with a knob at each end, from the side of the lower half to the side of the upper one. */
function stay(parent: THREE.Group, fittings: Fittings, finishes: Finishes, from: THREE.Vector3, to: THREE.Vector3) {
  const along = to.clone().sub(from);
  const bar = new THREE.Mesh(
    new RoundedBoxGeometry(STAY.thickness, along.length() + STAY.width, STAY.width, 2, 1.2),
    finishes.chrome,
  );
  bar.position.copy(from).addScaledVector(along, 0.5);
  bar.quaternion.setFromUnitVectors(ABOVE, along.clone().normalize());
  bar.name = 'fold-stay';
  bar.userData = { kind: 'cabinet-structure' };
  parent.add(bar);
  const side = Math.sign(from.x);
  for (const end of [from, to]) {
    fittings.put(
      'stay-knob',
      () => new THREE.CylinderGeometry(STAY.knob, STAY.knob, 6, 28).rotateZ(Math.PI / 2),
      finishes.grip,
      end.clone().setX(end.x + side * 3.5),
    );
    fittings.put(
      'stay-pin',
      () => new THREE.CylinderGeometry(3.6, 3.6, 3, 16).rotateZ(Math.PI / 2),
      finishes.chrome,
      end.clone().setX(end.x + side * 7),
    );
  }
}

/** The measures of the case in the world, as they follow from its banks and rows. */
function shapeOf({ banks, rows }: Case) {
  const upper = banks.find(bank => bank.id === UPPER_BANK)!,
    width = Math.max(...rows.map(row => row.capacityHp)) * HP_MM,
    height = Math.max(...rows.map(row => row.offsetMm + row.pitchMm));
  const half = halfOf({ width, height, depth: FOLD_DEPTH_MM }),
    reach = half.halfWidth + HALF.edge,
    proud = half.front + HALF.edge,
    deep = half.back - HALF.edge;
  const turned = new THREE.Matrix4()
    .makeRotationX((-upper.tiltDeg * Math.PI) / 180)
    .setPosition(upper.xMm, upper.yMm, upper.zMm);
  const corners = (of: THREE.Matrix4): ProfilePoint[] =>
    (
      [
        [half.top + HALF.edge, deep],
        [half.top + HALF.edge, proud],
        [half.bottom - HALF.edge, proud],
        [half.bottom - HALF.edge, deep],
      ] as const
    ).map(([y, z]) => {
      const { y: up, z: ahead } = point(0, y, z).applyMatrix4(of);
      return { y: up, z: ahead };
    });
  const lower = banks.find(bank => bank.id === LOWER_BANK)!;
  const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(lower.xMm, lower.yMm, lower.zMm);
  const outlines: CabinetOutline[] = [corners(turned), corners(flat)].map(points => ({
    points,
    minX: upper.xMm - reach,
    maxX: upper.xMm + reach,
  }));
  return { half, height, outlines, front: height + HALF.rim + HALF.edge };
}

export const foldBody: CaseBody = {
  depth: bank => bank.wallDepthMm,
  build({ case: of, mounts, object, kit }) {
    const finishes = finishesOf(kit);
    for (const mount of mounts) {
      const half = new THREE.Group(),
        fittings = createFittings(kit);
      half.name = `fold-half:${mount.bank.id}`;
      box({ object: half, fittings, finishes }, mount);
      if (fittings.meshes().length) half.add(...fittings.meshes());
      const hardware = createFittings(kit);
      latches(hardware, finishes, mount);
      mount.group.add(half, ...hardware.meshes());
    }
    const upper = mounts.find(({ bank }) => bank.id === UPPER_BANK)!,
      lower = mounts.find(({ bank }) => bank.id === LOWER_BANK)!;
    const { half, height, outlines, front } = shapeOf(of),
      fittings = createFittings(kit);

    // The handle lies on the front end of the lower half, turned to stick out of it.
    const handle = new THREE.Group(),
      held = createFittings(kit);
    handle.position.set(0, half.bottom - HALF.edge, (half.front + half.back) / 2);
    handle.rotation.x = Math.PI;
    carryHandle(held, finishes, point(0, 0, 0));
    handle.add(...held.meshes());
    lower.group.add(handle);

    for (const side of [-1, 1] as const) {
      const out = side * (half.halfWidth + HALF.edge + STAY.out),
        depth = (half.front + half.back) / 2;
      stay(
        object,
        fittings,
        finishes,
        worldOf(lower, out, -Math.min(96, height * 0.55), depth),
        worldOf(upper, out, -height * 0.55, depth),
      );
      fittings.put(
        'hinge-barrel',
        () =>
          new THREE.CylinderGeometry(HINGE_BARREL.radius, HINGE_BARREL.radius, HINGE_BARREL.length, 20).rotateZ(
            Math.PI / 2,
          ),
        finishes.chrome,
        point(side * half.halfWidth * HINGE_BARREL.at, HINGE.y, HINGE.z),
      );
      for (const z of [HINGE.z + FOOT_INSET, front - FOOT_INSET])
        foot(fittings, finishes, point(side * (half.halfWidth - FOOT_INSET), FOOT_MM, z), FOOT_MM);
    }
    mainsSocket(
      fittings,
      { black: finishes.well, brass: finishes.brass },
      point(half.halfWidth + HALF.edge, FOOT_MM + 44, 22),
    );
    object.add(...fittings.meshes());
    return outlines;
  },
  bounds(of) {
    const { outlines, front } = shapeOf(of),
      bounds = new THREE.Box3();
    for (const { points, minX, maxX } of outlines)
      for (const { y, z } of points) bounds.expandByPoint(point(minX, y, z)).expandByPoint(point(maxX, y, z));
    // The stays stand beside the case and the handle in front of it.
    bounds.expandByScalar(HALF.edge * 2);
    bounds.min.y = 0;
    bounds.max.z = Math.max(bounds.max.z, front + HANDLE_REACH_MM);
    return bounds;
  },
};
