import * as THREE from 'three';
import type { ProfilePoint } from '../cabinetProfile.ts';
import type { Fittings } from './fittings.ts';
import type { SideProfile } from './lake.ts';
import { CHEEK_MM, cheekGeometry } from './lakeCheek.ts';
import { screw, toggleLatch, type LakeFinishes } from './lakeParts.ts';

/**
 * The feet of the Case From Lake: under each end of the angled part a stand, hinged there, that carries the upright part.
 * Open, its upper edge lies against the underside of the angled part along one straight line, where a latch holds it; its
 * back goes straight down to the desk. The back of the case above it steps in to the upright part, which is shallower.
 */

/** How round the upper back corner of a stand is. */
const CORNER_MM = 10,
  CURVE_STEPS = 8;
/** Screws stand this far in from the edges of a stand. */
const SCREW_INSET_MM = 16;

export type FootShape = {
  /** The back of the cheek above, down to the line the stand closes against. */
  cheekRear: ProfilePoint[];
  outline: ProfilePoint[];
  /** That line, from the back down. */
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

/**
 * How the back runs from `above`, the lower end of the upright back, to the angled back that goes from `corner` to `end`:
 * out to the depth of the lower part, `behind` its panels, by a slope of 45°, and straight down until it meets the line of
 * the angled back. An upright part as deep as that has no step.
 */
export function backStep(above: ProfilePoint, corner: ProfilePoint, end: ProfilePoint, behind: number) {
  const z = Math.min(above.z, corner.z, -behind),
    shoulder = { y: above.y - (above.z - z), z },
    // Where the line of the angled back, taken on past its corner, reaches the back.
    part = (z - end.z) / (corner.z - end.z);
  return { shoulder, meeting: { y: Math.min(shoulder.y, end.y + (corner.y - end.y) * part), z } };
}

/**
 * The stand under an end of the case, or none where no angled part hangs below an upright one. `members` are the banks of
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
    above = upright.at(-1)!.rear[1]!;
  const { shoulder, meeting } = backStep(above, corner, end, angled[0]!.behind);
  const at = rear.indexOf(corner),
    under = rear[rear.indexOf(end) - 1];
  return {
    cheekRear: [...rear.slice(0, at), meeting, ...(shoulder.z < above.z ? [shoulder] : []), ...rear.slice(at + 1)],
    outline: [
      end,
      ...curve(towards(meeting, end, CORNER_MM), meeting, { y: meeting.y - CORNER_MM, z: meeting.z }),
      { y: ground, z: meeting.z },
      // Where the parting line ends above the desk, the stand reaches on under it to where the flat part begins.
      ...(end.y > ground + 1 && under ? [under] : []),
    ],
    seam: [meeting, end],
    back: meeting.z,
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
