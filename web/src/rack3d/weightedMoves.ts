import * as THREE from 'three';
import { SPRINGS, springStep, type Moving, type Spring } from '../design/motion.ts';

/** `offered` is held in front of a place, `lands` comes down on it, `slides` makes room. */
export type MoveKind = 'offered' | 'lands' | 'slides';

const SPRING: Record<MoveKind, Spring> = { offered: SPRINGS.carry, lands: SPRINGS.land, slides: SPRINGS.lift };
/** What lands comes over its place this far out first, and then goes in, where its screws catch. */
const PROUD_MM = 7,
  OVER_MM = 3;
/** What hits a rail bounces back with this part of its speed. */
const BOUNCE = 0.25;

/**
 * Lets modules get to where they were put with some weight, from wherever they are seen now. It only knows how far
 * each one still is from its place, so places may change at any time, also from one part of the case to another.
 */
export type WeightedMoves = {
  /** To be told before a module is put somewhere else, so that it can set off from where it is seen. */
  leaves(id: string, body: Body): void;
  /** The module has been put somewhere. It stays exactly there until the next step. A `guest` isn't at home there. */
  placed(id: string, body: Body, kind: MoveKind, guest: boolean): void;
  /** Somebody else moves it from now on. */
  release(id: string): void;
  /** Which ones haven't arrived yet. */
  onTheWay(): Iterable<string>;
  /** Moves everything on. Returns whether anything moved, once more after it has come to rest. */
  step(seconds: number, animated: boolean): boolean;
  /** Puts everything where it was going. Returns whether anything was still on its way. */
  finish(): boolean;
};

/** Something that moves, and its middle in its own space, around which it turns. */
export type Body = { group: THREE.Object3D; middle: THREE.Vector3 };
/** `position` is where the middle is. */
type Pose = { position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 };
type Move = {
  body: Body;
  kind: MoveKind;
  guest: boolean;
  /** The place it is going to, in the world. */
  place: Pose;
  /** How far it is still away: along each axis, and how much of its turn is left. */
  away: [Moving, Moving, Moving];
  turn: THREE.Quaternion;
  left: Moving;
  /** How far it is still held out of the place it lands on. */
  proud: Moving;
};

const newPose = (): Pose => ({
  position: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
  scale: new THREE.Vector3(),
});
const AXES = ['x', 'y', 'z'] as const,
  NO_TURN = new THREE.Quaternion();

const partsOf = ({ away, left, proud }: Move): Moving[] => [...away, left, proud];
const rests = (move: Move) => partsOf(move).every(({ value, speed }) => !value && !speed);

export function createWeightedMoves(): WeightedMoves {
  const moves = new Map<string, Move>(),
    before = new Map<string, Pose>();
  let moving = false;
  const shown = newPose(),
    world = new THREE.Matrix4(),
    inverse = new THREE.Matrix4(),
    offset = new THREE.Vector3(),
    outward = new THREE.Vector3(),
    turned = new THREE.Quaternion(),
    axis = new THREE.Vector3();

  const readPose = ({ group, middle }: Body, into: Pose) => {
    group.updateWorldMatrix(true, false);
    group.matrixWorld.decompose(into.position, into.quaternion, into.scale);
    into.position.copy(middle).applyMatrix4(group.matrixWorld);
    return into;
  };
  /** Where it is on its way, without its swing. */
  const hung = ({ place, away, turn, left }: Move, into: Pose) => {
    offset.set(away[0].value, away[1].value, away[2].value);
    into.position.copy(place.position).add(offset);
    into.quaternion.copy(place.quaternion);
    if (left.value) into.quaternion.premultiply(turned.slerpQuaternions(NO_TURN, turn, left.value));
    return into;
  };
  const show = (move: Move) => {
    const {
      body: { group, middle },
      place,
      proud,
    } = move;
    hung(move, shown);
    if (proud.value)
      shown.position.addScaledVector(outward.set(0, 0, 1).applyQuaternion(place.quaternion), proud.value);
    shown.position.sub(axis.copy(middle).multiply(place.scale).applyQuaternion(shown.quaternion));
    world.compose(shown.position, shown.quaternion, place.scale);
    if (group.parent) world.premultiply(inverse.copy(group.parent.matrixWorld).invert());
    world.decompose(group.position, group.quaternion, group.scale);
  };
  /** Nothing goes into a rail: what comes down on it gives a little and comes to rest. */
  const stopAtRail = ({ place, away }: Move) => {
    outward.set(0, 0, 1).applyQuaternion(place.quaternion);
    const depth = AXES.reduce((sum, name, index) => sum + outward[name] * away[index]!.value, 0);
    if (depth >= 0) return;
    const speed = AXES.reduce((sum, name, index) => sum + outward[name] * away[index]!.speed, 0);
    AXES.forEach((name, index) => {
      away[index]!.value -= outward[name] * depth;
      if (speed < 0) away[index]!.speed -= outward[name] * speed * (1 + BOUNCE);
    });
  };

  /** How far out of its place a landing module wants to be: until it is over it, a little. */
  const proudOf = ({ kind, place, away }: Move) => {
    if (kind !== 'lands') return 0;
    offset
      .set(away[0].value, away[1].value, away[2].value)
      .projectOnPlane(outward.set(0, 0, 1).applyQuaternion(place.quaternion));
    return offset.length() > OVER_MM ? PROUD_MM : 0;
  };

  return {
    release(id) {
      moves.delete(id);
      before.delete(id);
    },
    leaves(id, body) {
      const known = moves.get(id),
        pose = known ? hung(known, newPose()) : readPose(body, newPose());
      before.set(id, pose);
    },
    placed(id, body, kind, guest) {
      const from = before.get(id),
        known = moves.get(id),
        place = readPose(body, known?.place ?? newPose());
      before.delete(id);
      if (!from) return;
      offset.subVectors(from.position, place.position);
      turned.copy(place.quaternion).invert().premultiply(from.quaternion);
      const turns = turned.angleTo(NO_TURN) > 1e-3;
      if (!known && !guest && !turns && offset.lengthSq() < 1e-6) return;
      const move: Move = known ?? {
        body,
        kind,
        guest,
        place,
        away: [
          { value: 0, speed: 0 },
          { value: 0, speed: 0 },
          { value: 0, speed: 0 },
        ],
        turn: new THREE.Quaternion(),
        left: { value: 0, speed: 0 },
        proud: { value: 0, speed: 0 },
      };
      Object.assign(move, { body, kind, guest });
      AXES.forEach((name, index) => {
        move.away[index]!.value = offset[name];
      });
      move.turn.copy(turned);
      move.left.value = turns ? 1 : 0;
      if (!turns) move.left.speed = 0;
      moves.set(id, move);
    },
    step(seconds, animated) {
      const before = moving;
      moving = false;
      for (const [id, move] of moves) {
        const parts = partsOf(move);
        if (!move.body.group.parent) {
          moves.delete(id);
          continue;
        }
        if (rests(move)) {
          if (!move.guest) moves.delete(id);
          continue;
        }
        const spring = SPRING[move.kind],
          proud = proudOf(move);
        for (const part of parts)
          if (!animated) Object.assign(part, { value: 0, speed: 0 });
          else
            moving =
              springStep(part, part === move.proud ? proud : 0, spring, seconds, part === move.left ? 1 : 100) ||
              moving;
        if (move.kind === 'lands') stopAtRail(move);
        show(move);
      }
      return moving || before;
    },
    *onTheWay() {
      for (const [id, move] of moves) if (!rests(move)) yield id;
    },
    finish() {
      let any = false;
      for (const move of moves.values()) {
        any ||= !rests(move);
        for (const part of partsOf(move)) Object.assign(part, { value: 0, speed: 0 });
        show(move);
      }
      moves.clear();
      return any;
    },
  };
}
