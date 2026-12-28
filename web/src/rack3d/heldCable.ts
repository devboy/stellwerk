import * as THREE from 'three';
import type { Patched } from '../model/patched.ts';
import type { Connection, Endpoint } from '../generated/contracts.ts';
import type { Lead } from '../model/leads.ts';
import { continues, heldCable, pluggedSide, savedCable, type CableInHand } from '../model/cableInHand.ts';
import { createRope, type Point3, type Rope } from '../hardware/rope.ts';
import { equalEndpoints } from '../model/projectIndex.ts';
import { plugTail, ropeEnd, type CableBody } from './cableBody.ts';
import type { HandedCable } from './cableLayer.ts';
import { CABLE_CLEARANCE, heldArch, type CableAnchor } from './cableRoute.ts';
import { NEW_CABLE, seatKey, type CableSeats } from './cableSeats.ts';
import type { Obstacle } from './obstacles.ts';
import { CONTACT_LENGTH } from './plugShapes.ts';
import { createSway, type Sway } from './sway.ts';
import { drape } from './drape.ts';

/** Where the plug in the hand should be: what it points at, and how far off that it floats. */
export type HandPose = CableAnchor & { lift: number };

export type HeldCableInput = {
  project: Patched;
  /** Every cable of the scene, those of the desk too. */
  connections: readonly Connection[];
  hand: CableInHand | null;
  /** The jack of the desk the other end is in, where the rack's own hand doesn't know of it. */
  plugged: Endpoint | null;
  seats: CableSeats;
  obstacles: readonly Obstacle[];
  /** The line of a cable that hangs in the rack. */
  line(cableId: string): readonly Point3[] | null;
  animated: boolean;
  /** Where a lead of this colour hangs in the holder. */
  holderPlug(color: string, lead: Lead): CableAnchor | null;
  /** The kind of lead in hand, which its free ends are drawn as; none while it can still become either. */
  lead: Lead | undefined;
};

/**
 * The cable in the user's hand, with its loose plug at the pointer. When it is plugged in it hands its line over, so
 * that the finished cable goes on from exactly there; when it is given up it falls out of the picture.
 */
export type HeldCable = {
  object: THREE.Group;
  /** Follows the project. Returns the cable that was just plugged in or put back, if any. */
  sync(input: HeldCableInput): HandedCable | null;
  /** Moves the hand. While the camera moves the plug has to keep up closely, or it would trail behind the pointer. */
  aim(pose: HandPose, cameraMoves: boolean): void;
  /** Pushes the plug into the jack it is held at; the hand stays there until the project follows. */
  pushIn(endpoint: Endpoint, seat: CableAnchor): void;
  /** What the depth of the hand is measured from where it points at nothing: the jack of the other end, or the cable itself. */
  reference(): CableAnchor | null;
  /** What there is to see: the tip of the loose plug, the middle of the cable in hand, and how many cables fall. */
  seen(): { tip: THREE.Vector3 | null; middle: THREE.Vector3 | null; line: readonly THREE.Vector3[]; falling: number };
  /** Whether this is a cable still in the hand, and not one the project already has back. */
  shows(hand: CableInHand | null): boolean;
  /** Shakes the loose plug a little: there is nothing here to plug it into. */
  nudge(): void;
  /** Goes on by this much time and returns whether anything moved. Without animation the cable follows but never swings. */
  step(seconds: number, animated: boolean): boolean;
  dispose(): void;
};

/** How fast the hand follows the pointer and the first plug goes in; the time in which most of the way is done. */
const FOLLOW_S = 0.045,
  FOLLOW_CAMERA_S = 0.012;
const PUSH_IN_S = 0.17;
const FALL_S = 0.3;
/** The project follows a click within this time, or the cable is still in the hand. */
const LONGEST_WAIT_S = 1.2;
const START_LIFT = 9;
/** A patch cable doesn't bend more tightly than this, in millimetres. */
const BEND_RADIUS = 16;
/** The cable in the hand shines a little in its own colour. */
const HELD_GLOW = 0.35;
const NUDGE = { seconds: 0.28, turns: 2, millimetres: 4 };

const plugTip = ({ position, normal, lift }: HandPose) =>
  position.clone().addScaledVector(normal, lift - CONTACT_LENGTH);

/** The plug or clip that sits at the first point of a line, with its jacket leaving along it. */
function plugAtStart(points: readonly Point3[], socket?: CableAnchor['socket']): CableAnchor {
  const first = new THREE.Vector3().copy(points[0] as THREE.Vector3),
    normal = new THREE.Vector3()
      .copy(points[2] as THREE.Vector3)
      .sub(first)
      .normalize();
  return {
    position: first.addScaledVector(
      normal,
      -plugTail({ position: new THREE.Vector3(), normal, socket }).position.length(),
    ),
    normal,
    ...(socket && { socket }),
  };
}

const between = (from: CableAnchor, to: CableAnchor) =>
  new THREE.Vector3().addVectors(from.position, to.position).multiplyScalar(0.5);

const pluggedSeat = (hand: CableInHand, seats: CableSeats) =>
  hand.kind === 'loose'
    ? undefined
    : seats.plugs.get(hand.kind === 'new' ? NEW_CABLE : seatKey(hand.cableId, pluggedSide(hand)));

export function createHeldCable(createBody: () => CableBody): HeldCable {
  const object = new THREE.Group();
  object.name = 'held-cable';
  type Held = {
    hand: CableInHand;
    before: readonly Connection[];
    /** The jack the other end is in. */
    end: Endpoint | null;
    body: CableBody;
    rope: Rope;
    /** The line that is drawn: the rope's, or near its jacks the arch it will stand in. */
    line: Point3[];
    /** What keeps the arch from moving as stiffly as it is worked out. */
    sway: Sway;
    /** The end that is not in the hand. Without an endpoint it hangs freely. */
    other: { endpoint: Endpoint | null; anchor: CableAnchor; lift: number };
    loose: HandPose;
    wanted: HandPose;
    followsIn: number;
    /** The jack the loose end was pushed into, and how long ago. */
    pushed: { endpoint: Endpoint; age: number } | null;
    /** How long ago it was nudged. */
    nudged: number | null;
  };
  type Falling = {
    body: CableBody;
    rope: Rope;
    off: readonly THREE.Vector3[];
    plugs: readonly [CableAnchor, CableAnchor];
    from: readonly [THREE.Vector3, THREE.Vector3];
    lifts: readonly [number, number];
    age: number;
  };
  let held: Held | null = null,
    obstacles: readonly Obstacle[] = [],
    lead: Lead | undefined;
  const falling = new Set<Falling>();

  const pushOut = (point: Point3) => {
    for (const obstacle of obstacles) obstacle.pushOut(point, CABLE_CLEARANCE);
  };
  /** An end that is in nothing yet, or near what this kind does not go into, shows the plug or clip of its kind. */
  const worn = <End extends CableAnchor>(end: End): End =>
    lead === 'clip' ? { ...end, socket: 'pin' } : lead && end.socket === 'pin' ? { ...end, socket: undefined } : end;
  const draw = ({ body, rope, line, sway, other, loose: free }: Held, shake: number) => {
    if (!other.endpoint) other.anchor = plugAtStart(rope.points, lead === 'clip' ? 'pin' : undefined);
    const loose = worn(free);
    const lifts = [other.lift, loose.lift + shake] as const,
      // With one end hanging free there is no arch to stand in.
      shape = other.endpoint ? heldArch(plugTail(other.anchor, lifts[0]), plugTail(loose, lifts[1])) : null;
    drape(rope.points, rope.length()).forEach((point, index) => {
      const into = line[index]!,
        arch = shape?.arch[index],
        part = shape?.part ?? 0;
      into.x = arch ? point.x + (arch.x - point.x) * part : point.x;
      into.y = arch ? point.y + (arch.y - point.y) * part : point.y;
      into.z = arch ? point.z + (arch.z - point.z) * part : point.z;
      // Most in the middle, and nothing where it leaves the plugs.
      const along = index / (rope.points.length - 1),
        give = part * 16 * along * along * (1 - along) * (1 - along);
      into.x += sway.offset.x * give;
      into.y += sway.offset.y * give;
      into.z += sway.offset.z * give;
    });
    body.pose(line, [other.anchor, loose], lifts);
  };

  /** Where the loose plug starts, and the line the cable hangs along already. */
  const startOf = (
    { hand, line, holderPlug }: HeldCableInput & { hand: CableInHand },
    anchor: CableAnchor | undefined,
    before: Held | null,
  ): { loose: HandPose; points?: readonly Point3[] } => {
    // The first plug of a loose cable went into a jack: the other one, still hanging, comes up to the hand.
    if (hand.kind === 'new' && before?.hand.kind === 'loose')
      return {
        loose: { ...plugAtStart(before.rope.points, lead === 'clip' ? 'pin' : undefined), lift: 0 },
        points: [...before.rope.points].reverse().map(point => ({ ...point })),
      };
    if (hand.kind === 'replug') {
      const known = line(hand.cableId),
        points = known && hand.side === 'from' ? [...known].reverse() : known;
      if (points)
        return {
          loose: { ...plugAtStart([...points].reverse(), lead === 'clip' ? 'pin' : undefined), lift: 0 },
          points,
        };
    }
    if (hand.kind === 'loose') {
      const hanging = holderPlug(hand.color, hand.lead ?? 'patch');
      if (hanging)
        return { loose: { position: hanging.position.clone(), normal: hanging.normal.clone(), lift: CONTACT_LENGTH } };
    }
    const beside = anchor ?? { position: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0) };
    return {
      loose: {
        position: beside.position
          .clone()
          .addScaledVector(beside.normal, 30)
          .add(new THREE.Vector3(8, 0, 0)),
        normal: beside.normal.clone(),
        lift: CONTACT_LENGTH,
      },
    };
  };
  const take = (input: HeldCableInput & { hand: CableInHand }, before: Held | null): Held | null => {
    const { project, hand, seats, animated } = input;
    // A new cable's first jack may be on another thing of the desk, which the project knows nothing of; its seat does.
    const cable = hand.kind === 'new' ? { plugged: hand.from, color: hand.color } : heldCable(project, hand);
    if (!cable) return null;
    const anchor = pluggedSeat(hand, seats);
    if (cable.plugged && !anchor) return null;
    const { loose, points } = startOf(input, anchor, before),
      body = createBody();
    body.style(cable.color ?? '#c68d57');
    body.inLight(true);
    // It lies in front of everything else, and that has to be seen on panels of any colour.
    body.rim('held');
    body.glow(HELD_GLOW);
    object.add(body.object);
    const lift = hand.kind === 'new' && !points ? START_LIFT : 0;
    const rope = createRope({
      start: anchor ? ropeEnd(anchor, lift) : null,
      end: ropeEnd(worn(loose), loose.lift),
      from: points,
      swings: animated,
      bendRadius: BEND_RADIUS,
      pushOut,
    });
    const other = {
      endpoint: cable.plugged,
      anchor: anchor ?? plugAtStart(rope.points, lead === 'clip' ? 'pin' : undefined),
      lift,
    };
    return {
      hand,
      body,
      rope,
      line: rope.points.map(point => ({ ...point })),
      sway: createSway(between(other.anchor, loose)),
      other,
      loose,
      wanted: { ...loose, position: loose.position.clone(), normal: loose.normal.clone() },
      followsIn: FOLLOW_S,
      pushed: null,
      nudged: null,
      before: input.connections,
      end: cable.plugged ?? input.plugged,
    };
  };
  /** The cable in the project or on the desk that this one has become, or null while it is still in the hand. */
  const finished = (
    { hand, before, end, pushed }: Held,
    connections: readonly Connection[],
    letGo: boolean,
  ): Connection | null => {
    const cable = savedCable(before, connections, hand, end);
    // A pulled cable is there all along: it is done once it is let go, or has moved to where its plug went in.
    if (cable && hand.kind === 'replug' && cable.id === hand.cableId)
      return letGo || (pushed && equalEndpoints(cable[hand.side], pushed.endpoint)) ? cable : null;
    return cable;
  };
  const handOver = ({ hand, line, other, loose, end }: Held, cable: Connection): HandedCable => {
    const pluggedFirst = hand.kind === 'replug' ? hand.side === 'to' : !!end && equalEndpoints(cable.from, end);
    const points = line.map(point => ({ ...point })),
      lifts = [other.lift, loose.lift] as const;
    return {
      cableId: cable.id,
      points: pluggedFirst ? points : points.reverse(),
      lifts: pluggedFirst ? lifts : [lifts[1], lifts[0]],
    };
  };
  const letFall = ({ body, rope, line, other, loose }: Held) => {
    body.rim(null);
    body.glow(0);
    // It falls from the shape it was seen in, which may not be quite the rope's.
    const off = rope.points.map((point, index) =>
      new THREE.Vector3().copy(line[index] as THREE.Vector3).sub(point as THREE.Vector3),
    );
    rope.letGo();
    const ends = [rope.points[0]!, rope.points.at(-1)!].map(point =>
      new THREE.Vector3().copy(point as THREE.Vector3),
    ) as [THREE.Vector3, THREE.Vector3];
    falling.add({
      body,
      rope,
      off,
      plugs: [other.anchor, worn(loose)],
      from: ends,
      lifts: [Math.max(other.lift, 0.1), loose.lift],
      age: 0,
    });
  };
  /** What the user held last, for as long as the props still show it after it was plugged in. */
  let done: CableInHand | null = null;

  return {
    object,
    sync(input) {
      const { project, connections, hand, seats } = input;
      if (hand) {
        obstacles = input.obstacles;
        lead = input.lead;
      }
      let handed: HandedCable | null = null,
        before: Held | null = null;
      if (held) {
        // The same cable may be described anew while it is held, which is not letting go of it.
        const kept = !!hand && continues(held.hand, hand),
          cable = finished(held, connections, !kept);
        if (cable) {
          handed = handOver(held, cable);
          object.remove(held.body.object);
          held.body.dispose();
          done = held.hand;
          held = null;
        } else if (hand && kept && held.hand !== hand) {
          held.hand = hand;
          held.body.style(heldCable(project, hand)?.color ?? '#c68d57');
        } else if (hand?.kind === 'new' && held.hand.kind === 'loose') {
          before = held;
          object.remove(held.body.object);
          held.body.dispose();
          held = null;
        } else if (held.hand !== hand) {
          letFall(held);
          held = null;
        }
      }
      if (done && !(hand && continues(done, hand))) done = null;
      if (hand && !held && !done) held = take({ ...input, hand }, before);
      if (held && hand) held.end = held.other.endpoint ?? input.plugged;
      const anchor = held && pluggedSeat(held.hand, seats);
      if (held && anchor) held.other.anchor = anchor;
      return handed;
    },
    aim(pose, cameraMoves) {
      if (!held || held.pushed) return;
      held.wanted = pose;
      held.followsIn = cameraMoves ? FOLLOW_CAMERA_S : FOLLOW_S;
    },
    pushIn(endpoint, seat) {
      if (!held) return;
      held.wanted = { ...seat, lift: 0 };
      held.followsIn = FOLLOW_S;
      held.pushed = { endpoint, age: 0 };
    },
    reference: () => (held ? (held.other.endpoint ? held.other.anchor : held.loose) : null),
    seen() {
      const line = held?.line.map(({ x, y, z }) => new THREE.Vector3(x, y, z)) ?? [];
      return { tip: held && plugTip(held.loose), middle: line[line.length >> 1] ?? null, line, falling: falling.size };
    },
    shows: hand => hand !== null && !(done && continues(done, hand)),
    nudge() {
      if (held) held.nudged = 0;
    },
    step(seconds, animated) {
      let moved = false;
      if (held) {
        const { rope, other, loose, wanted } = held,
          part = !animated ? 1 : 1 - Math.exp(-seconds / held.followsIn);
        if (held.pushed && (held.pushed.age += seconds) > LONGEST_WAIT_S) held.pushed = null;
        const off =
          loose.position.distanceTo(wanted.position) +
          Math.abs(loose.lift - wanted.lift) +
          loose.normal.distanceTo(wanted.normal) * 10;
        if (off > 0.02) {
          loose.position.lerp(wanted.position, part);
          loose.normal.lerp(wanted.normal, part).normalize();
          loose.lift += (wanted.lift - loose.lift) * part;
          moved = true;
        }
        if (other.lift > 0) {
          other.lift = !animated ? 0 : Math.max(0, other.lift - (START_LIFT * seconds) / PUSH_IN_S);
          moved = true;
        }
        let shake = 0;
        if (held.nudged !== null) {
          held.nudged += seconds;
          const passed = animated ? Math.min(1, held.nudged / NUDGE.seconds) : 1;
          shake = Math.sin(passed * Math.PI * 2 * NUDGE.turns) * (1 - passed) * NUDGE.millimetres;
          if (passed === 1) held.nudged = null;
          moved = true;
        }
        if (other.endpoint) rope.holdStart(ropeEnd(other.anchor, other.lift));
        rope.holdEnd(ropeEnd(worn(loose), loose.lift + shake));
        const swaying = animated && held.sway.follow(between(other.anchor, loose), seconds);
        if (rope.step(seconds) || moved || swaying) {
          draw(held, shake);
          moved = true;
        }
      }
      for (const fall of falling) {
        fall.age += seconds;
        if (fall.age >= FALL_S || !animated) {
          object.remove(fall.body.object);
          fall.body.dispose();
          falling.delete(fall);
        } else {
          fall.rope.step(seconds);
          const ends = [fall.rope.points[0]!, fall.rope.points.at(-1)!];
          const plugs = fall.plugs.map((plug, index) => ({
            position: plug.position
              .clone()
              .add(new THREE.Vector3().copy(ends[index] as THREE.Vector3).sub(fall.from[index]!)),
            normal: plug.normal,
            socket: plug.socket,
          })) as unknown as [CableAnchor, CableAnchor];
          fall.body.fade(1 - (fall.age / FALL_S) ** 2);
          const left = 1 - fall.age / FALL_S;
          fall.body.pose(
            fall.rope.points.map((point, index) =>
              new THREE.Vector3().copy(point as THREE.Vector3).addScaledVector(fall.off[index]!, left),
            ),
            plugs,
            fall.lifts,
          );
        }
        moved = true;
      }
      return moved;
    },
    dispose() {
      held?.body.dispose();
      for (const { body } of falling) body.dispose();
      falling.clear();
      object.clear();
    },
  };
}
