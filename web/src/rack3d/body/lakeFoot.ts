import * as THREE from 'three';
import type { ProfilePoint } from '../cabinetProfile.ts';
import type { Fittings } from './fittings.ts';
import type { SideProfile } from './lake.ts';
import { CHEEK_MM, cheekGeometry } from './lakeCheek.ts';
import { screw, toggleLatch, type LakeFinishes } from './lakeParts.ts';

/**
 * The feet of the Case From Lake: under each end of the angled part a second end piece, shaped like the one above it,
 * that stands on the desk and carries the upright part. The two edges round into a waist and part along the back of the
 * angled rows, where a latch holds them together.
 */

/** How far down the parting line the two curved edges meet it. */
const WAIST_MM = 34,
  CURVE_STEPS = 8;
/** Screws stand this far in from the edges of a foot. */
const SCREW_INSET_MM = 16;

/** How much of the back of an angled part this long the curved edge takes. */
export const waistReach = (lengthMm: number) => Math.min(WAIST_MM, lengthMm / 3);

export type FootShape = {
  /** The back of the cheek above, with its curved edge. */
  cheekRear: ProfilePoint[];
  outline: ProfilePoint[];
  /** The line the two part along, from the waist down. */
  seam: readonly [ProfilePoint, ProfilePoint];
  back: number;
  ground: number;
};

const towards = (from: ProfilePoint, to: ProfilePoint, mm: number): ProfilePoint => {
  const part = mm / Math.hypot(to.y - from.y, to.z - from.z);
  return { y: from.y + (to.y - from.y) * part, z: from.z + (to.z - from.z) * part };
};

/** The points of a curve that leaves `from` towards `corner` and arrives at `to` coming from it. */
const curve = (from: ProfilePoint, corner: ProfilePoint, to: ProfilePoint): ProfilePoint[] =>
  Array.from({ length: CURVE_STEPS + 1 }, (_, step) => {
    const part = step / CURVE_STEPS,
      rest = 1 - part;
    return {
      y: rest * rest * from.y + 2 * rest * part * corner.y + part * part * to.y,
      z: rest * rest * from.z + 2 * rest * part * corner.z + part * part * to.z,
    };
  });

/** The back between an upright part and the angled one below it, rounded as the edges of the cheeks are. */
export function backCurve(from: ProfilePoint, to: ProfilePoint, tiltDeg: number): ProfilePoint[] {
  // The corner is where the line straight down from `from` meets the line of the angled back through `to`.
  const slope = 1 / Math.tan((tiltDeg * Math.PI) / 180),
    corner = { y: to.y + (to.z - from.z) * slope, z: from.z };
  return curve(from, corner, to);
}

/**
 * The foot under an end of the case, or none where no angled part hangs below an upright one. `members` are the banks of
 * the end from the top down, `rear` the back of their cheek from the lowest bank up.
 */
export function footShape(
  members: readonly SideProfile[],
  rear: readonly ProfilePoint[],
  ground: number,
): FootShape | null {
  const upright = members.filter(item => item.tiltDeg === 0),
    angled = members.filter(item => item.tiltDeg > 0 && item.tiltDeg < 90);
  if (!upright.length || !angled.length) return null;
  const corner = angled[0]!.rear[0]!,
    end = angled.at(-1)!.rear[1]!,
    above = upright.at(-1)!.rear[1]!,
    back = Math.min(above.z, corner.z);
  const length = Math.hypot(end.y - corner.y, end.z - corner.z),
    reach = waistReach(length),
    waist = towards(corner, end, reach);
  const below = { y: Math.max(ground + reach / 2, corner.y - reach), z: back };
  // The back of the cheek runs from below the parting line up past its corner; the corner becomes the curved edge.
  const at = rear.indexOf(corner),
    under = rear[rear.indexOf(end) - 1];
  return {
    cheekRear: [...rear.slice(0, at), ...curve(waist, corner, above), ...rear.slice(at + 1)],
    outline: [
      end,
      ...curve(waist, corner, below),
      { y: ground, z: back },
      // Where the parting line ends above the desk, the foot reaches on under it to where the flat part begins.
      ...(end.y > ground + 1 && under ? [under] : []),
    ],
    seam: [waist, end],
    back,
    ground,
  };
}

export function addFoot(
  object: THREE.Group,
  fittings: Fittings,
  finishes: LakeFinishes & { cheek: THREE.Material[] },
  { outline, seam: [from, to], back, ground }: FootShape,
  { x, side, bankId }: { x: number; side: number; bankId: string },
) {
  const foot = new THREE.Mesh(cheekGeometry(outline, x), finishes.cheek);
  foot.name = `cabinet-foot:${side < 0 ? 'left' : 'right'}`;
  foot.userData = { kind: 'cabinet-structure', role: 'side', bankId };
  object.add(foot);

  const outer = x + (side * CHEEK_MM) / 2,
    normal = new THREE.Vector3(side, 0, 0),
    along = new THREE.Vector3(0, to.y - from.y, to.z - from.z).normalize();
  const middle = new THREE.Vector3(outer, (from.y + to.y) / 2, (from.z + to.z) / 2);
  toggleLatch(fittings, finishes, middle, normal, along.clone().multiplyScalar(side));
  // Into the foot, square to the parting line.
  const inwards = new THREE.Vector3(0, -along.z, along.y);
  for (const at of [
    new THREE.Vector3(outer, ground + SCREW_INSET_MM, back + SCREW_INSET_MM),
    new THREE.Vector3(outer, to.y, to.z)
      .addScaledVector(along, -SCREW_INSET_MM * 1.6)
      .addScaledVector(inwards, SCREW_INSET_MM),
  ])
    screw(fittings, finishes, at.setX(outer + side * 0.4), normal);
}
