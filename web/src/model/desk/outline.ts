/**
 * What things on the desk take of its top, seen from above: millimetres, x to the right and z towards the listener.
 */
import type { Place } from '../../generated/contracts.ts';
import { yawOf } from './place.ts';

export type Point = { x: number; z: number };
export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
export type Size = { width: number; depth: number };
/** The corners of a convex shape, going round. */
export type Outline = readonly Point[];

/** A case takes what its whole body reaches to, handles and feet with it, in the frame of its rack. */
export const caseOutline = ({ min, max }: { min: Point; max: Point }): Rect => ({
  minX: min.x,
  maxX: max.x,
  minZ: min.z,
  maxZ: max.z,
});

export const sizeOf = ({ minX, maxX, minZ, maxZ }: Rect): Size => ({ width: maxX - minX, depth: maxZ - minZ });
export const middleOf = ({ minX, maxX, minZ, maxZ }: Rect): Point => ({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 });
export const cornersOf = ({ minX, maxX, minZ, maxZ }: Rect): Outline => [
  { x: minX, z: minZ },
  { x: maxX, z: minZ },
  { x: maxX, z: maxZ },
  { x: minX, z: maxZ },
];

/** The smallest rectangle along the desk's edges around all of these points. */
export function rectAround(points: readonly Point[]): Rect {
  const xs = points.map(({ x }) => x),
    zs = points.map(({ z }) => z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

/** A point turned about the middle of the desk, as `yawOf` turns. */
export function turnedPoint({ x, z }: Point, yaw: number): Point {
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  return { x: x * cos + z * sin, z: z * cos - x * sin };
}

/** What a thing of this size takes where it stands: the place names the middle it is turned about. */
export function outlineAt({ width, depth }: Size, { x, z, turn }: Place): Outline {
  const yaw = yawOf(turn);
  return cornersOf({ minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 }).map(corner => {
    const at = turnedPoint(corner, yaw);
    return { x: at.x + x, z: at.z + z };
  });
}

/**
 * Where the frame of a thing has to be so that the middle of its outline is at its place. Places count from `origin`,
 * the middle of the first thing.
 */
export function frameAt(own: Rect, place: Place, origin: Point) {
  const yaw = yawOf(place.turn),
    middle = turnedPoint(middleOf(own), yaw);
  return { x: origin.x + place.x - middle.x, z: origin.z + place.z - middle.z, yaw };
}

/** What a thing takes of the desk: itself about its middle, and for a rack the modules that lie beside it. */
/** `beside` is what lies around a rack, and `around` what that keeps clear of; both counted from its middle. */
export type Footprint = { size: Size; beside: readonly (Rect & { id: string })[]; around?: readonly Outline[] };

/** All that a thing takes where it stands: itself first, then each that lies beside it. All turn with it. */
export function outlinesAt({ size, beside }: Footprint, place: Place): Outline[] {
  const yaw = yawOf(place.turn);
  const lying = beside.map(rect =>
    cornersOf(rect).map(corner => {
      const { x, z } = turnedPoint(corner, yaw);
      return { x: x + place.x, z: z + place.z };
    }),
  );
  return [outlineAt(size, place), ...lying];
}
