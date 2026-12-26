import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Fittings } from './fittings.ts';

/**
 * The hardware of the Case From Lake: black ribbed guards over its corners and black toggle latches across the seams
 * where it closes, both held by small brass screws.
 */

export type LakeFinishes = Record<'black' | 'brass', THREE.Material>;

type Axis = 'x' | 'y' | 'z';
/** A guard's plate on a side face, how far the plates on the other faces reach across the narrow cheek, and how proud they stand. */
const GUARD = { side: 26, cheek: 13, thickness: 2.6, proud: 1.6 };
/** The ridges moulded into each plate. */
const RIDGE = { at: [-7, 0, 7], width: 2.6, height: 1, inset: 3 };

const rounded = (size: Record<Axis, number>, radius: number) => () =>
  new RoundedBoxGeometry(size.x, size.y, size.z, 2, radius);

export function screw(fittings: Fittings, finishes: LakeFinishes, at: THREE.Vector3, normal: THREE.Vector3) {
  fittings.put(
    'brass-screw',
    () => new THREE.CylinderGeometry(1.5, 1.7, 0.9, 12),
    finishes.brass,
    at,
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal),
    false,
  );
}

/** A guard over the corner at `at`, whose faces look outward along each axis by the sign of `out`. */
export function cornerGuard(fittings: Fittings, finishes: LakeFinishes, at: THREE.Vector3, out: THREE.Vector3) {
  for (const normal of ['x', 'y', 'z'] as const) {
    const size: Record<Axis, number> = { x: GUARD.cheek, y: GUARD.side, z: GUARD.side };
    size[normal] = GUARD.thickness;
    const position = at.clone();
    for (const axis of ['x', 'y', 'z'] as const)
      position[axis] +=
        out[axis] * (axis === normal ? GUARD.proud - GUARD.thickness / 2 : -size[axis] / 2 + GUARD.proud);
    fittings.put(`guard-${normal}`, rounded(size, 1.1), finishes.black, position);
    // The ridges run along the longer side of their plate, one beside the other across it.
    const [along, across]: [Axis, Axis] = normal === 'x' ? ['z', 'y'] : normal === 'y' ? ['z', 'x'] : ['y', 'x'];
    const bar: Record<Axis, number> = { x: 0, y: 0, z: 0 };
    bar[along] = size[along] - RIDGE.inset * 2;
    bar[across] = Math.min(RIDGE.width, size[across] / 5);
    bar[normal] = RIDGE.height * 2;
    for (const offset of RIDGE.at) {
      const ridge = position.clone();
      ridge[across] += (offset * size[across]) / GUARD.side;
      ridge[normal] += (out[normal] * GUARD.thickness) / 2;
      fittings.put(`guard-ridge-${normal}`, rounded(bar, 0.6), finishes.black, ridge);
    }
  }
  const head = at.clone().addScaledVector(out, -GUARD.side * 0.72 + GUARD.proud);
  head.x = at.x + out.x * (GUARD.proud + 0.4);
  screw(fittings, finishes, head, new THREE.Vector3(out.x, 0, 0));
}

/** A toggle latch that holds a seam shut: it lies on the face with this normal and reaches across a seam that runs `along`. */
export function toggleLatch(
  fittings: Fittings,
  finishes: LakeFinishes,
  at: THREE.Vector3,
  normal: THREE.Vector3,
  along: THREE.Vector3,
) {
  const across = new THREE.Vector3().crossVectors(normal, along),
    turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, across, normal));
  const place = (x: number, y: number, z: number) =>
    at.clone().addScaledVector(along, x).addScaledVector(across, y).addScaledVector(normal, z);
  const part = (name: string, size: [number, number, number], x: number, y: number, z: number) =>
    fittings.put(
      name,
      rounded({ x: size[0], y: size[1], z: size[2] }, Math.min(...size) * 0.4),
      finishes.black,
      place(x, y, z),
      turn,
    );
  part('latch-plate', [19, 19, 2.2], 0, -11, 1.1);
  part('latch-catch', [19, 9, 2.2], 0, 11, 1.1);
  part('latch-lever', [11, 19, 3], 0, -5, 3.4);
  part('latch-hook', [13, 3.2, 3.2], 0, 9.5, 3.4);
  for (const y of [-17.5, 13]) for (const x of [-6.5, 6.5]) screw(fittings, finishes, place(x, y, 2.4), normal);
}

/** The mains inlet with its switch, set into the right end of the flat part; its long side runs toward the front. */
export function mainsSocket(fittings: Fittings, finishes: LakeFinishes, at: THREE.Vector3) {
  const place = (y: number, z: number, out: number) => new THREE.Vector3(at.x + out, at.y + y, at.z + z);
  const part = (
    name: string,
    material: THREE.Material,
    size: Record<Axis, number>,
    y: number,
    z: number,
    out: number,
  ) => fittings.put(name, rounded(size, Math.min(size.x, size.y, size.z) * 0.35), material, place(y, z, out));
  part('mains-plate', finishes.black, { x: 2.4, y: 52, z: 32 }, 0, 0, 1.2);
  part('mains-inlet', finishes.black, { x: 2.6, y: 26, z: 20 }, -9, 0, 2.8);
  for (const [y, z] of [
    [-14, -2],
    [-9, 3],
    [-4, -2],
  ] as const)
    part('mains-pin', finishes.brass, { x: 1.6, y: 2, z: 5 }, y, z, 4);
  part('mains-switch', finishes.black, { x: 5, y: 11, z: 18 }, 14, 0, 2.4);
  for (const y of [-23, 23]) screw(fittings, finishes, place(y, 0, 2.6), new THREE.Vector3(1, 0, 0));
}
