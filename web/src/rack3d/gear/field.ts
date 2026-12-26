import * as THREE from 'three';
import type { GearRecess } from '../../generated/contracts.ts';

/** The edges of a side in the order every outline here has them, counterclockwise from its lower left corner. */
export const EDGES = ['bottom', 'right', 'top', 'left'] as const;
export type Edge = (typeof EDGES)[number];

/** How far a field stays from each edge; from one it runs out over, not at all. */
export const marginsOf = ({ marginsMm }: Pick<GearRecess, 'marginsMm'>) => EDGES.map(edge => marginsMm[edge] ?? 0);
/** Whether a field runs out over an edge of its side. */
export const runsOut = (recess: GearRecess) => marginsOf(recess).includes(0);

/** Points on the rounding of a corner. */
const CORNER_STEPS = 6;
/** How far onto the floor the shade of the rim reaches, in depths of the field and at most in millimetres. */
const SHADE = { depths: 3, mostMm: 9, dark: 0.42, upper: 0.2 };

/** Triangles with their normals, in the plane of a wall: x and y in it, z out of it. */
export type Patch = { positions: number[]; normals: number[] };

export const patch = (): Patch => ({ positions: [], normals: [] });

/** Adds a triangle whichever way round it is given: it faces the way its normals do. */
export function triangle(into: Patch, points: readonly THREE.Vector3[], normals: readonly THREE.Vector3[]) {
  const [a, b, c] = points as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const facing = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
  for (const index of facing.dot(normals[0]!) < 0 ? [0, 2, 1] : [0, 1, 2]) {
    into.positions.push(...points[index]!.toArray());
    into.normals.push(...normals[index]!.toArray());
  }
}

/**
 * A convex outline, counterclockwise, each side from a point to the next moved inwards by its margin and the corners
 * rounded. Any two have as many points.
 */
export function fieldOutline(
  polygon: readonly THREE.Vector2[],
  margins: readonly number[],
  corner: number,
): THREE.Vector2[] {
  const count = polygon.length,
    /** Out of each side, that from a corner to the next. */
    outward = polygon.map((from, index) => {
      const to = polygon[(index + 1) % count]!;
      return new THREE.Vector2(to.y - from.y, from.x - to.x).normalize();
    });
  return polygon.flatMap((at, index) => {
    const before = outward[(index + count - 1) % count]!,
      after = outward[index]!,
      // Where the two sides meet once each has moved in.
      [one, other] = [margins[(index + count - 1) % count]! + corner, margins[index]! + corner],
      slant = before.dot(after),
      middle = at
        .clone()
        .addScaledVector(before, (slant * other - one) / (1 - slant * slant))
        .addScaledVector(after, (slant * one - other) / (1 - slant * slant));
    const from = before.angle(),
      turn = (after.angle() - from + Math.PI * 2) % (Math.PI * 2);
    return Array.from({ length: CORNER_STEPS + 1 }, (_, step) => {
      const angle = from + (turn * step) / CORNER_STEPS;
      return new THREE.Vector2(middle.x + Math.cos(angle) * corner, middle.y + Math.sin(angle) * corner);
    });
  });
}

const OUT = new THREE.Vector3(0, 0, 1);

/** Fills an outline, around a hole if there is one, at this height over the wall. */
export function filled(into: Patch, outline: THREE.Vector2[], z: number, hole?: THREE.Vector2[]) {
  const points = [...outline, ...(hole ?? [])].map(({ x, y }) => new THREE.Vector3(x, y, z));
  for (const corners of THREE.ShapeUtils.triangulateShape(outline, hole ? [hole] : []))
    triangle(
      into,
      corners.map(index => points[index]!),
      [OUT, OUT, OUT],
    );
}

/** The walls that lead from the rim of a field down to its floor. */
export function steps(into: Patch, outline: readonly THREE.Vector2[], depth: number) {
  const middle = outline.reduce((sum, at) => sum.add(at), new THREE.Vector2()).divideScalar(outline.length);
  outline.forEach((from, index) => {
    const to = outline[(index + 1) % outline.length]!;
    const inward = new THREE.Vector3(from.y - to.y, to.x - from.x, 0).normalize();
    if (inward.x * (middle.x - from.x) + inward.y * (middle.y - from.y) < 0) inward.negate();
    const at = ({ x, y }: THREE.Vector2, z: number) => new THREE.Vector3(x, y, z),
      normals = [inward, inward, inward];
    triangle(into, [at(from, 0), at(to, 0), at(to, -depth)], normals);
    triangle(into, [at(from, 0), at(to, -depth), at(from, -depth)], normals);
  });
}

/** The shade the rim leaves along the edge of the floor, on a wall darker below its upper side: black, with how dark it is. */
export function shade(
  polygon: readonly THREE.Vector2[],
  recess: GearRecess,
): { positions: number[]; colors: number[] } {
  const { side, depthMm, cornerMm = 0 } = recess,
    reach = Math.min(SHADE.mostMm, depthMm * SHADE.depths),
    margins = marginsOf(recess),
    rim = fieldOutline(polygon, margins, cornerMm),
    end = fieldOutline(
      polygon,
      margins.map(margin => margin && margin + reach),
      Math.max(0, cornerMm - reach),
    ),
    upper = side === 'top' ? 0 : SHADE.upper,
    middleY = (Math.min(...rim.map(({ y }) => y)) + Math.max(...rim.map(({ y }) => y))) / 2,
    positions: number[] = [],
    colors: number[] = [];
  const put = ({ x, y }: THREE.Vector2, dark: number) => {
    positions.push(x, y, -depthMm);
    colors.push(0, 0, 0, dark);
  };
  const darkAt = ({ y }: THREE.Vector2) => SHADE.dark + (y > middleY ? upper : -upper);
  rim.forEach((from, index) => {
    const next = (index + 1) % rim.length,
      to = rim[next]!;
    put(from, darkAt(from));
    put(to, darkAt(to));
    put(end[next]!, 0);
    put(from, darkAt(from));
    put(end[next]!, 0);
    put(end[index]!, 0);
  });
  return { positions, colors };
}

/** Whether this point of the wall lies in its field. */
export function inField(polygon: readonly THREE.Vector2[], recess: GearRecess, x: number, y: number) {
  const outline = fieldOutline(polygon, marginsOf(recess), recess.cornerMm ?? 0);
  return outline.every((from, index) => {
    const to = outline[(index + 1) % outline.length]!;
    return (to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x) >= 0;
  });
}
