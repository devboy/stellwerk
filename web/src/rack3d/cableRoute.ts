import * as THREE from 'three';
import type { Port } from '../generated/contracts.ts';
import type { Obstacle } from './obstacles.ts';

/**
 * What a plug sits on and which way that faces. With an `exit` it carries another plug on its back, so its own cable
 * comes out of its top beside that one, on the side of the `exit`. `onPlug` says that it sits on such a back itself, not
 * in a jack of a panel.
 */
export type CableAnchor = {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  exit?: THREE.Vector3;
  onPlug?: boolean;
  /** Of a plug's tail: how far its cable has to go straight on before it may bend. */
  lead?: number;
  /** What the jack takes, as a port says it; a 3.5 mm jack says nothing. */
  socket?: Port['socket'];
};

const POINTS = 44;
const STEPS = 110;
const CONSTRAINT_PASSES = 5;
const GRAVITY = 0.34;
const DAMPING = 0.9;
/** How strongly the jacket resists bending over two and over six segments. */
const BENDING = [
  [2, 0.9],
  [5, 0.42],
  [11, 0.1],
] as const;
export const CABLE_CLEARANCE = 4;
/** Cables that meet lie over one another instead of sharing the same space. */
const STACKING = { layers: 5, step: 3.6 };

/** Closer than this, a patch cable is too stiff to sag and simply arches from jack to jack. */
const ARCH_SPAN = 75;

/** `bow` moves the middle of the arch aside, where it would otherwise lie along itself. */
function archBetween(start: CableAnchor, end: CableAnchor, span: number, rise: number, bow?: THREE.Vector3) {
  const reach = 10 + span * 0.62 + rise * 0.6;
  const control = ({ position, normal }: CableAnchor) => {
    const point = position.clone().addScaledVector(normal, reach);
    return bow ? point.add(bow) : point;
  };
  return new THREE.CubicBezierCurve3(start.position, control(start), control(end), end.position).getSpacedPoints(
    POINTS - 1,
  );
}

/** How far apart, seen along the jack, two plugs are before the arch between them has room enough by itself. */
const ROOM_MM = 28;

/**
 * A plug held right before or behind the other leaves their arch no room. It then bows downwards, always to that side,
 * the less the further the plugs are apart and the nearer the held one is to being as deep in as the other.
 */
function bowOf(start: CableAnchor, end: CableAnchor) {
  const apart = end.position.clone().sub(start.position),
    deep = Math.abs(apart.dot(start.normal)),
    aside = apart.addScaledVector(start.normal, -apart.dot(start.normal)).length();
  const amount = ROOM_MM * Math.max(0, 1 - aside / ROOM_MM) * THREE.MathUtils.smoothstep(deep, 0, 20);
  return new THREE.Vector3(0, -amount, 0).addScaledVector(start.normal, amount * start.normal.y);
}

/**
 * The shape a cable in the hand is drawn towards while its plugs are near: the arch it will stand in once both are in,
 * so that seating it changes little, and it has one side only, however the hand moves. Further apart it hangs freely.
 * Returns how much of the arch is in it, and the arch.
 */
export function heldArch(start: CableAnchor, end: CableAnchor): { part: number; arch: THREE.Vector3[] } | null {
  const span = start.position.distanceTo(end.position),
    part = 1 - THREE.MathUtils.smoothstep(span, ARCH_SPAN * 0.8, ARCH_SPAN * 1.5);
  return part > 0 ? { part, arch: archBetween(start, end, span, CABLE_CLEARANCE * 3, bowOf(start, end)) } : null;
}

/** Where a cable may begin to bend, and the straight way there. */
function straightStart(tail: CableAnchor) {
  if (!tail.lead) return { straight: [], from: tail };
  const at = (along: number) => tail.position.clone().addScaledVector(tail.normal, along);
  return {
    straight: [tail.position, at(tail.lead / 2)],
    from: { position: at(tail.lead), normal: tail.normal },
  };
}

/**
 * Hangs a cable between two plug tails. The jacket leaves each plug along its axis, sags under its own weight and
 * comes to rest on whatever obstacle it meets. `looseness` is how much longer than usual it is, as a part of the way
 * between its ends. The result depends only on the arguments.
 */
export function routeCable(
  start: CableAnchor,
  end: CableAnchor,
  routeIndex: number,
  obstacles: readonly Obstacle[],
  looseness = 0,
): THREE.Vector3[] {
  const first = straightStart(start),
    last = straightStart(end);
  return [
    ...first.straight,
    ...hang(first.from, last.from, routeIndex, obstacles, looseness),
    ...last.straight.reverse(),
  ];
}

function hang(
  start: CableAnchor,
  end: CableAnchor,
  routeIndex: number,
  obstacles: readonly Obstacle[],
  looseness: number,
): THREE.Vector3[] {
  const span = start.position.distanceTo(end.position);
  const clearance = CABLE_CLEARANCE + (routeIndex % STACKING.layers) * STACKING.step;
  const slack = 20 + Math.min(60, span * 0.1) + (routeIndex % 5) * 6 + span * looseness;
  if (span < ARCH_SPAN) return archBetween(start, end, span, clearance);
  const length = span + slack;
  const segment = length / (POINTS - 1);
  const handle = Math.max(14, Math.min(130, span * 0.36 + 18));
  const curve = new THREE.CubicBezierCurve3(
    start.position,
    start.position.clone().addScaledVector(start.normal, handle),
    end.position.clone().addScaledVector(end.normal, handle),
    end.position,
  );
  const points = curve.getSpacedPoints(POINTS - 1);
  points[1]!.copy(start.position).addScaledVector(start.normal, segment);
  points[POINTS - 2]!.copy(end.position).addScaledVector(end.normal, segment);
  const previous = points.map(point => point.clone());
  const movable = (index: number) => index > 1 && index < POINTS - 2;
  const delta = new THREE.Vector3();
  const separate = (first: number, second: number, distance: number, strength: number) => {
    const a = points[first]!,
      b = points[second]!;
    delta.subVectors(b, a);
    const current = delta.length();
    if (current < 1e-9) return;
    const share = (movable(first) ? 1 : 0) + (movable(second) ? 1 : 0);
    if (!share) return;
    delta.multiplyScalar((((current - distance) / current) * strength) / share);
    if (movable(first)) a.add(delta);
    if (movable(second)) b.sub(delta);
  };

  for (let step = 0; step < STEPS; step += 1) {
    for (let index = 2; index < POINTS - 2; index += 1) {
      const point = points[index]!,
        last = previous[index]!;
      delta.subVectors(point, last).multiplyScalar(DAMPING);
      last.copy(point);
      point.add(delta);
      point.y -= GRAVITY;
    }
    for (let pass = 0; pass < CONSTRAINT_PASSES; pass += 1) {
      for (const [reach, strength] of BENDING) {
        for (let index = 0; index + reach < POINTS; index += 1) {
          if (points[index]!.distanceToSquared(points[index + reach]!) < (segment * reach) ** 2)
            separate(index, index + reach, segment * reach, strength);
        }
      }
      for (let index = 0; index < POINTS - 1; index += 1) separate(index, index + 1, segment, 1);
    }
    for (let index = 2; index < POINTS - 2; index += 1)
      for (const obstacle of obstacles) obstacle.pushOut(points[index]!, clearance);
  }
  relax(points, movable, obstacles, clearance);
  return points;
}

const SMOOTHING_PASSES = 46;
const FREE_PASSES = 4;

/** A stiff jacket spreads every bend along its length: average out corners, resting on obstacles until the last passes. */
function relax(
  points: THREE.Vector3[],
  movable: (index: number) => boolean,
  obstacles: readonly Obstacle[],
  clearance: number,
) {
  const average = new THREE.Vector3();
  const at = (index: number) => points[Math.min(points.length - 1, Math.max(0, index))]!;
  for (let pass = 0; pass < SMOOTHING_PASSES; pass += 1) {
    for (let index = 0; index < points.length; index += 1) {
      if (!movable(index)) continue;
      // Fourth-order smoothing: removes bending but leaves the overall sag alone.
      average
        .set(0, 0, 0)
        .addScaledVector(at(index - 1), 4)
        .addScaledVector(at(index + 1), 4)
        .sub(at(index - 2))
        .sub(at(index + 2))
        .multiplyScalar(1 / 6);
      points[index]!.lerp(average, 0.75);
      if (pass < SMOOTHING_PASSES - FREE_PASSES)
        for (const obstacle of obstacles) obstacle.pushOut(points[index]!, clearance);
    }
  }
}
