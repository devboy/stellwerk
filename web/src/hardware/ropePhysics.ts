import { BEND_ARCS, BENDING, FRICTION, GRAVITY, PASSES, ROPE_POINTS, STEP_S } from './ropeSettings.ts';
import type { Point3, RopeEnd } from './rope.ts';

const LAST = ROPE_POINTS - 1;

export const distance = (a: Point3, b: Point3) => {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z;
  return Math.sqrt(x * x + y * y + z * z);
};

/**
 * The cable as points: where each is and where it was, three numbers to a point, and which of them move freely. The
 * solver runs thousands of times a frame for a few cables, so it works on flat arrays.
 */
export type Body = { at: Float64Array; before: Float64Array; moves: Uint8Array };

export function createBody(points: readonly Readonly<Point3>[]): Body {
  const at = Float64Array.from(points.flatMap(({ x, y, z }) => [x, y, z]));
  return { at, before: at.slice(), moves: new Uint8Array(points.length) };
}

/** Writes where the points are now into these. */
export function show({ at }: Body, points: readonly Point3[]): void {
  for (let index = 0; index < ROPE_POINTS; index += 1) {
    const point = points[index]!;
    point.x = at[index * 3]!;
    point.y = at[index * 3 + 1]!;
    point.z = at[index * 3 + 2]!;
  }
}

/** Every free point goes on as it was going, slowed to `keep` of it, and falls. */
export function glide({ at, before, moves }: Body, keep: number): void {
  for (let index = 0; index < ROPE_POINTS; index += 1)
    for (let axis = 0; axis < 3; axis += 1) {
      const here = index * 3 + axis,
        travelled = (at[here]! - before[here]!) * keep;
      before[here] = at[here]!;
      if (moves[index]) at[here] = at[here]! + travelled - (axis === 1 ? GRAVITY * STEP_S * STEP_S : 0);
    }
}

/** Puts a point of a held end where the plug has it, this far out of it. */
export function pin({ at }: Body, index: number, { at: from, direction }: RopeEnd, segment: number): void {
  at[index * 3] = from.x + direction.x * segment;
  at[index * 3 + 1] = from.y + direction.y * segment;
  at[index * 3 + 2] = from.z + direction.z * segment;
}

/** Moves two points towards being this far apart, or with `onlyApart` only away from each other. */
function separate(
  { at, moves }: Body,
  first: number,
  second: number,
  wanted: number,
  strength: number,
  onlyApart: boolean,
): void {
  const a = first * 3,
    b = second * 3,
    x = at[b]! - at[a]!,
    y = at[b + 1]! - at[a + 1]!,
    z = at[b + 2]! - at[a + 2]!,
    squared = x * x + y * y + z * z;
  if (squared < 1e-18 || (onlyApart && squared >= wanted * wanted)) return;
  const now = Math.sqrt(squared),
    firstMoves = moves[first]!,
    secondMoves = moves[second]!;
  if (!firstMoves && !secondMoves) return;
  const part = (((now - wanted) / now) * strength) / (firstMoves && secondMoves ? 2 : 1);
  if (firstMoves) {
    at[a] = at[a]! + x * part;
    at[a + 1] = at[a + 1]! + y * part;
    at[a + 2] = at[a + 2]! + z * part;
  }
  if (secondMoves) {
    at[b] = at[b]! - x * part;
    at[b + 1] = at[b + 1]! - y * part;
    at[b + 2] = at[b + 2]! - z * part;
  }
}

/** How far apart two points this many segments away from each other are, at the least, on a bend of this radius. */
const widest = (segment: number, bendRadius: number) =>
  BEND_ARCS.map(arc => {
    const over = Math.max(2, Math.round((arc * bendRadius) / segment));
    return [over, 2 * bendRadius * Math.sin(Math.min(Math.PI, (over * segment) / bendRadius) / 2)] as const;
  });

/**
 * The jacket resists bending and never bends more tightly than its radius, and neighbours keep the length of a segment
 * between them.
 */
export function relax(body: Body, segment: number, stiffness: number, bendRadius = 0): void {
  const bends = bendRadius ? widest(segment, bendRadius) : [];
  for (let pass = 0; pass < PASSES; pass += 1) {
    for (const [over, apart] of bends)
      for (let index = 0; index + over < ROPE_POINTS; index += 1) separate(body, index, index + over, apart, 1, true);
    for (let kind = 0; kind < BENDING.length; kind += 1)
      for (
        let index = 0, over = BENDING[kind]![0], strength = BENDING[kind]![1];
        index + over < ROPE_POINTS;
        index += 1
      )
        separate(body, index, index + over, segment * over, strength * stiffness, true);
    // Both ways in turn, so that neither end of the cable is favoured.
    if (pass % 2)
      for (let index = LAST - 1; index >= 0; index -= 1) separate(body, index, index + 1, segment, 1, false);
    else for (let index = 0; index < LAST; index += 1) separate(body, index, index + 1, segment, 1, false);
  }
}

const probe: Point3 = { x: 0, y: 0, z: 0 };

/** Moves what got into something solid back out, where it rubs. Returns the largest distance a point travelled. */
export function rest({ at, before, moves }: Body, pushOut: ((point: Point3) => void) | undefined): number {
  let furthest = 0;
  for (let index = 0; index < ROPE_POINTS; index += 1) {
    const x = index * 3,
      y = x + 1,
      z = x + 2;
    if (pushOut && moves[index]) {
      probe.x = at[x]!;
      probe.y = at[y]!;
      probe.z = at[z]!;
      pushOut(probe);
      if (probe.x !== at[x] || probe.y !== at[y] || probe.z !== at[z]) {
        at[x] = probe.x;
        at[y] = probe.y;
        at[z] = probe.z;
        before[x] = before[x]! + (probe.x - before[x]!) * FRICTION;
        before[y] = before[y]! + (probe.y - before[y]!) * FRICTION;
        before[z] = before[z]! + (probe.z - before[z]!) * FRICTION;
      }
    }
    const dx = at[x]! - before[x]!,
      dy = at[y]! - before[y]!,
      dz = at[z]! - before[z]!;
    furthest = Math.max(furthest, dx * dx + dy * dy + dz * dz);
  }
  return Math.sqrt(furthest);
}
