import {
  AIR_DRAG,
  FULLY_STIFF_SEGMENT,
  HANGING_LENGTH,
  LONGEST_PAUSE_S,
  PAY_OUT,
  REST_AFTER_S,
  REST_SPEED,
  ROPE_POINTS,
  SHORTEST,
  STEP_S,
  STRAIGHT_LEAD,
  STILL_DRAG,
  TAKE_IN,
} from './ropeSettings.ts';
import { createBody, distance, glide, pin, relax, rest, show } from './ropePhysics.ts';

/** Millimetres, Y up. A flat picture leaves Z at 0. */
export type Point3 = { x: number; y: number; z: number };

/** Where an end is held, and the direction in which the jacket leaves the plug. */
export type RopeEnd = { at: Point3; direction: Point3 };

export type RopeOptions = {
  /** Null lets the start hang freely from the held end. */
  start: RopeEnd | null;
  end: RopeEnd;
  /** The line it hangs along already, if it was a cable before. */
  from?: readonly Readonly<Point3>[];
  /** The tightest it bends, so that it has no kinks however close its ends are. Unbounded without one. */
  bendRadius?: number;
  /** False lets it follow without swinging. */
  swings?: boolean;
  /** Moves a point that got into something solid back to its surface. */
  pushOut?(point: Point3): void;
};

/**
 * A cable that is being handled: it hangs, swings, resists bending and rests on things. It pays out as its ends move
 * apart. Time runs in fixed steps, so the motion doesn't depend on the frame rate.
 */
export type Rope = {
  /** The same objects all the time; they move with every step. */
  readonly points: readonly Readonly<Point3>[];
  length(): number;
  holdStart(end: RopeEnd): void;
  holdEnd(end: RopeEnd): void;
  /** Lets go of both ends, so that the cable falls. */
  letGo(): void;
  /** Goes on by this much time and returns whether the cable is still moving. */
  step(seconds: number): boolean;
};

const LAST = ROPE_POINTS - 1;

const copy = ({ x, y, z }: Point3): Point3 => ({ x, y, z });
/** The point this part of the way along a line, counted in its points. */
export function pointAlong(line: readonly Readonly<Point3>[], part: number): Point3 {
  const at = part * (line.length - 1),
    low = Math.min(line.length - 2, Math.floor(at)),
    rest = at - low,
    a = line[low]!,
    b = line[low + 1]!;
  return { x: a.x + (b.x - a.x) * rest, y: a.y + (b.y - a.y) * rest, z: a.z + (b.z - a.z) * rest };
}
/** A little longer than the way between its ends, like a cable one would choose for it. */
const comfortableLength = (span: number, bendRadius: number) =>
  // Enough to come round from one plug to the other without bending tighter than it may.
  Math.max(SHORTEST, Math.PI * 2 * bendRadius + span * 0.5, span + 26 + Math.min(60, span * 0.14));

const downFrom = ({ at }: RopeEnd): RopeEnd => ({
  at: { x: at.x, y: at.y - HANGING_LENGTH, z: at.z },
  direction: { x: 0, y: 1, z: 0 },
});

/** The points to begin with: along the line it had, or in a curve out of both plugs. Returns them and the way along them. */
function firstLine(
  start: RopeEnd,
  end: RopeEnd,
  length: number,
  from: RopeOptions['from'],
): { points: Point3[]; curved: number } {
  const span = distance(start.at, end.at),
    reach = (length - span) * 0.6 + span * 0.25;
  const points: Point3[] = [];
  let curved = 0;
  for (let index = 0; index < ROPE_POINTS; index += 1) {
    const t = index / LAST,
      a = (1 - t) ** 3,
      b = 3 * t * (1 - t) ** 2,
      c = 3 * t * t * (1 - t),
      d = t ** 3;
    const along = (axis: keyof Point3) =>
      a * start.at[axis] +
      b * (start.at[axis] + start.direction[axis] * reach) +
      c * (end.at[axis] + end.direction[axis] * reach) +
      d * end.at[axis];
    points.push(from ? pointAlong(from, t) : { x: along('x'), y: along('y'), z: along('z') });
    // Ends that start close together need more than the way between them to come round.
    if (index) curved += distance(points[index - 1]!, points[index]!);
  }
  return { points, curved };
}

const approach = (from: Point3, to: Point3, part: number) => {
  from.x += (to.x - from.x) * part;
  from.y += (to.y - from.y) * part;
  from.z += (to.z - from.z) * part;
};

export function createRope({ start: heldStart, end, from, swings = true, bendRadius = 0, pushOut }: RopeOptions): Rope {
  const hangs = heldStart === null,
    start = heldStart ?? downFrom(end);
  const held = {
    start: { at: copy(start.at), direction: copy(start.direction) },
    end: { at: copy(end.at), direction: copy(end.direction) },
  };
  const target = copy(end.at),
    origin = copy(start.at);
  const comfortable = comfortableLength(distance(start.at, end.at), bendRadius);
  const { points, curved } = firstLine(start, end, comfortable, from);
  const body = createBody(points);
  let length = hangs ? HANGING_LENGTH : Math.max(comfortable, curved);
  let free = false,
    untilStep = 0,
    calmFor = 0,
    resting = false;

  /** How many segments at each held end go straight out of the plug. */
  const leadOf = (segment: number) => Math.max(1, Math.round((bendRadius * STRAIGHT_LEAD) / segment));

  /** One fixed step. Returns the largest distance a point travelled. */
  const advance = (): number => {
    const span = distance(held.start.at, held.end.at),
      wanted = comfortableLength(span, bendRadius);
    if (!free && !hangs)
      length = Math.max(length + (wanted - length) * (wanted > length ? PAY_OUT : TAKE_IN) * STEP_S, span * 1.03);
    const segment = length / LAST;
    const lead = leadOf(segment);
    for (let index = 0; index < ROPE_POINTS; index += 1)
      body.moves[index] = !free && ((!hangs && index <= lead) || index >= LAST - lead) ? 0 : 1;
    glide(body, Math.exp(-(swings ? AIR_DRAG : STILL_DRAG) * STEP_S));
    if (!free) {
      for (let index = 0; index <= lead; index += 1) {
        if (!hangs) pin(body, index, held.start, segment * index);
        pin(body, LAST - index, held.end, segment * index);
      }
    }
    relax(body, segment, Math.min(1, segment / FULLY_STIFF_SEGMENT), bendRadius);
    return rest(body, pushOut);
  };

  const hold = (own: RopeEnd, wanted: Point3, { at, direction }: RopeEnd) => {
    if (distance(wanted, at) < 1e-6 && distance(own.direction, direction) < 1e-6) return;
    Object.assign(wanted, copy(at));
    Object.assign(own.direction, copy(direction));
    resting = false;
    calmFor = 0;
  };

  return {
    points,
    length: () => length,
    holdStart: next => hold(held.start, origin, next),
    holdEnd: next => hold(held.end, target, next),
    letGo() {
      free = true;
      resting = false;
      calmFor = 0;
    },
    step(seconds) {
      if (resting) return false;
      untilStep += Math.min(seconds, LONGEST_PAUSE_S);
      const steps = Math.floor(untilStep / STEP_S + 1e-6);
      untilStep = Math.max(0, untilStep - steps * STEP_S);
      for (let step = 0; step < steps && !resting; step += 1) {
        // The ends travel evenly through the steps of a frame, however far the pointer jumped.
        const part = 1 / (steps - step);
        approach(held.start.at, origin, part);
        approach(held.end.at, target, part);
        calmFor = advance() < REST_SPEED * STEP_S ? calmFor + STEP_S : 0;
        resting = calmFor >= REST_AFTER_S;
      }
      if (steps) show(body, points);
      return !resting;
    },
  };
}
