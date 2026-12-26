import * as THREE from 'three';
import type { CameraPose } from './cameraRig.ts';

/**
 * How far the user's hand takes the camera, and how it gets there. Ways across the picture are in parts of its height, so
 * that the same way is the same movement on every screen.
 */
export type CameraLimits = {
  turn(pose: CameraPose, right: number, down: number): CameraPose;
  pan(pose: CameraPose, right: number, down: number): CameraPose;
  /** `by` is the logarithm of how much farther away. */
  zoom(pose: CameraPose, by: number): CameraPose;
  /** The nearest pose to the wanted one that can be reached. */
  within(from: CameraPose, wanted: CameraPose): CameraPose;
};

/** Around a rack, in its own frame: in front of it, above the desk, and never away from what belongs to it. */
export type Room = {
  /** What the camera looks at stays in here. */
  around: THREE.Box3;
  deskY: number;
  farthest: number;
  /** How far in front the camera has to be at this place, so that it is in nothing and has nothing in its way. */
  frontAt(x: number, y: number): number;
};

/** A module looked at closely: where it is seen from as a whole, and the space its front takes. */
export type CloseShot = { pose: CameraPose; face: THREE.Box3 };

export const PITCH_LIMIT = 1.45,
  YAW_LIMIT = 1.4;
export const DISTANCE = { min: 130, max: 5200 };
/** Within limits the camera looks up no steeper than this; from right below, the desk would push it around. */
const LOOKS_UP = 0.4;
const CLEAR_MM = { desk: 75, front: 45 };
/** Radians for a way as long as the picture is high, and the most that scrolling turns the camera, for each unit of zoom. */
const TURN = { yaw: 1.9, pitch: 1.5, perZoom: 0.8 };
/** This far before a limit the camera begins to slow down. */
const SOFT = { turn: 0.35, way: 90, zoom: 0.25 };
/**
 * Close up: at least this many times nearer than the module as a whole, or until only this much of it is in the picture,
 * and a little further back. Zoomed out, it can still be nudged by this part of the picture's height.
 */
const CLOSE = { nearer: 3, seenMm: 60, further: 1.2, give: 0.04, soft: 0.08 };

export const directionOf = ({ yaw, pitch }: Pick<CameraPose, 'yaw' | 'pitch'>) =>
  new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

/** How much is seen from top to bottom where the camera looks, in millimetres. */
export const seenFrom = ({ distance, fov }: Pick<CameraPose, 'distance' | 'fov'>) =>
  2 * distance * Math.tan(THREE.MathUtils.degToRad(fov / 2));

/** Moves on by this much, slower and slower towards a limit. From beyond it, the only way is back. */
function eased(at: number, by: number, min: number, max: number, soft: number): number {
  const room = by > 0 ? max - at : at - min;
  return room <= 0 ? at : at + Math.sign(by) * Math.min(room, Math.abs(by) * Math.min(1, room / soft));
}

/** Looking at the same place from this far, the camera can go down to here. */
function lowestPitch({ target, distance }: CameraPose, { deskY }: Room): number {
  return Math.max(
    -LOOKS_UP,
    Math.asin(THREE.MathUtils.clamp((deskY + CLEAR_MM.desk - target.y) / distance, -1, Math.sin(PITCH_LIMIT))),
  );
}

/** How far the camera would be somewhere it has no business to be, in millimetres. */
function astray(pose: CameraPose, { frontAt }: Room): number {
  const { x, y, z } = directionOf(pose).multiplyScalar(pose.distance).add(pose.target);
  return Math.max(0, frontAt(x, y) + CLEAR_MM.front - z);
}

const wrapped = (yaw: number) => yaw - Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI;

/** Whether this is a place from which the rack is seen: not inside, behind or below it. */
export function inRoom(pose: CameraPose, room: Room): boolean {
  return (
    !astray(pose, room) &&
    Math.abs(wrapped(pose.yaw)) <= YAW_LIMIT &&
    pose.distance <= room.farthest &&
    directionOf(pose).y * pose.distance + pose.target.y > room.deskY
  );
}

const between = (from: CameraPose, to: CameraPose, part: number): CameraPose => ({
  target: from.target.clone().lerp(to.target, part),
  yaw: THREE.MathUtils.lerp(from.yaw, to.yaw, part),
  pitch: THREE.MathUtils.lerp(from.pitch, to.pitch, part),
  distance: THREE.MathUtils.lerp(from.distance, to.distance, part),
  fov: to.fov,
});
const ROUNDS = 7;

/** The largest part of something that is still possible, if none of it is. */
function mostOf(possible: (part: number) => boolean): number {
  let low = 0,
    high = 1;
  for (let round = 0; round < ROUNDS; round += 1) {
    const middle = (low + high) / 2;
    if (possible(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** Goes as far towards a pose as nothing is in the way. From where the camera shouldn't be, it may always come back. */
function reachable(from: CameraPose, to: CameraPose, room: Room): CameraPose {
  const now = astray(from, room),
    free = (pose: CameraPose) => astray(pose, room) <= now + 1e-6;
  if (free(to)) return to;
  const part = mostOf(middle => free(between(from, to, middle)));
  return part ? between(from, to, part) : from;
}

/** Closer up there is less room beside the rack, so the camera comes round to its front as far as it has to. */
function roundToFront(pose: CameraPose, room: Room): CameraPose {
  const turned = (part: number) => ({ ...pose, yaw: pose.yaw * part }),
    free = (part: number) => !astray(turned(part), room);
  return free(1) || !free(0) ? pose : turned(mostOf(free));
}

export function roomLimits(room: Room): CameraLimits {
  const go = (from: CameraPose, next: Partial<CameraPose>) => reachable(from, { ...from, ...next }, room);
  /** What brings the camera nearer to the desk lets it look down more, instead of into it. */
  const goAbove = (from: CameraPose, next: Partial<CameraPose>) =>
    go(from, { ...next, pitch: Math.max(from.pitch, lowestPitch({ ...from, ...next }, room)) });
  const { min, max } = room.around;

  return {
    turn(pose, right, down) {
      const yaw = wrapped(pose.yaw);
      // One after the other, so that what stops one doesn't stop the other.
      const turned = go({ ...pose, yaw }, { yaw: eased(yaw, -right * TURN.yaw, -YAW_LIMIT, YAW_LIMIT, SOFT.turn) });
      return go(turned, {
        pitch: eased(turned.pitch, down * TURN.pitch, lowestPitch(turned, room), PITCH_LIMIT, SOFT.turn),
      });
    },
    pan(pose, right, down) {
      const scale = seenFrom(pose),
        across = pose.target.clone();
      across.x = eased(across.x, -right * scale * Math.cos(pose.yaw), min.x, max.x, SOFT.way);
      across.z = eased(across.z, right * scale * Math.sin(pose.yaw), min.z, max.z, SOFT.way);
      const moved = go(pose, { target: across });
      return goAbove(moved, {
        target: moved.target.clone().setY(eased(moved.target.y, down * scale, min.y, max.y, SOFT.way)),
      });
    },
    zoom(pose, by) {
      const farthest = Math.max(room.farthest, pose.distance),
        distance = THREE.MathUtils.clamp(pose.distance * Math.exp(by), DISTANCE.min, farthest),
        round = roundToFront({ ...pose, distance }, room).yaw - pose.yaw,
        most = Math.abs(by) * TURN.perZoom;
      const turned = go(pose, { yaw: pose.yaw + THREE.MathUtils.clamp(round, -most, most) });
      return goAbove(turned, { distance });
    },
    within(from, wanted) {
      const target = wanted.target.clone().clamp(min, max),
        kept = { ...wanted, target, yaw: THREE.MathUtils.clamp(wanted.yaw, -YAW_LIMIT, YAW_LIMIT) };
      return reachable(
        from,
        { ...kept, pitch: THREE.MathUtils.clamp(wanted.pitch, lowestPitch(kept, room), PITCH_LIMIT) },
        room,
      );
    },
  };
}

/** How far about the upright axis a matrix turns what it moves. */
export const yawOfMatrix = ({ elements }: THREE.Matrix4) => Math.atan2(elements[8]!, elements[10]!);

/** The pose as it is after `by` has turned and moved all of it. */
export const movedPose = (pose: CameraPose, by: THREE.Matrix4): CameraPose => ({
  ...pose,
  target: pose.target.clone().applyMatrix4(by),
  yaw: pose.yaw + yawOfMatrix(by),
});

/**
 * Limits that are measured from the front of something that stands at `at` in the world, turned and moved as it may be,
 * for poses in the world.
 */
export function limitsAt(limits: CameraLimits, at: THREE.Matrix4): CameraLimits {
  const matrix = at.clone(),
    back = at.clone().invert();
  const there = (pose: CameraPose) => movedPose(pose, back),
    here = (pose: CameraPose) => movedPose(pose, matrix);
  return {
    turn: (pose, right, down) => here(limits.turn(there(pose), right, down)),
    pan: (pose, right, down) => here(limits.pan(there(pose), right, down)),
    zoom: (pose, by) => here(limits.zoom(there(pose), by)),
    within: (from, wanted) => here(limits.within(there(from), there(wanted))),
  };
}

/** No limits to speak of, until there is a room. */
export const ANYWHERE = roomLimits({
  around: new THREE.Box3(new THREE.Vector3().setScalar(-Infinity), new THREE.Vector3().setScalar(Infinity)),
  deskY: -Infinity,
  farthest: DISTANCE.max,
  frontAt: () => -Infinity,
});

/** The camera stays where it is, for as long as it is on its way somewhere. */
export const STILL: CameraLimits = {
  turn: pose => pose,
  pan: pose => pose,
  zoom: pose => pose,
  within: from => from,
};

/**
 * In front of one module, straight on as it was framed. Any drag moves along the module; how far it goes grows with how
 * much nearer the camera is, so the module never leaves the picture.
 */
export function closeLimits({ pose: home, face }: CloseShot): CameraLimits {
  const middle = face.getCenter(new THREE.Vector3()),
    half = face.getSize(new THREE.Vector3()).multiplyScalar(0.5),
    /** Where in the picture the module is, for each unit of distance: beside the words, and a little above the middle. */
    aside = home.target.clone().sub(middle).setZ(0).divideScalar(home.distance);
  const distances = {
    min: Math.min(home.distance / CLOSE.nearer, (home.distance * CLOSE.seenMm) / seenFrom(home)),
    max: home.distance * CLOSE.further,
  };
  /** How far from the middle of the module the camera can be at this distance. */
  const reach = (half: number, distance: number) =>
    half * Math.max(0, 1 - distance / home.distance) + CLOSE.give * seenFrom({ ...home, distance });
  /** The point of the module that is where its middle was. */
  const looksAt = ({ target, distance }: CameraPose) => target.clone().addScaledVector(aside, -distance);
  const at = (x: number, y: number, distance: number): CameraPose => ({
    ...home,
    distance,
    target: new THREE.Vector3(x, y, home.target.z).addScaledVector(aside, distance),
  });
  const held = (x: number, y: number, distance: number) => {
    const across = reach(half.x, distance),
      up = reach(half.y, distance);
    return at(
      THREE.MathUtils.clamp(x, middle.x - across, middle.x + across),
      THREE.MathUtils.clamp(y, middle.y - up, middle.y + up),
      distance,
    );
  };
  const pan = (pose: CameraPose, right: number, down: number) => {
    const seen = seenFrom(pose),
      { x, y } = looksAt(pose),
      across = reach(half.x, pose.distance),
      up = reach(half.y, pose.distance);
    return at(
      eased(x, -right * seen, middle.x - across, middle.x + across, CLOSE.soft * seen),
      eased(y, down * seen, middle.y - up, middle.y + up, CLOSE.soft * seen),
      pose.distance,
    );
  };
  return {
    turn: pan,
    pan,
    zoom(pose, by) {
      const distance = Math.exp(
          eased(Math.log(pose.distance), by, Math.log(distances.min), Math.log(distances.max), SOFT.zoom),
        ),
        { x, y } = looksAt(pose);
      return held(x, y, distance);
    },
    within(_, wanted) {
      const { x, y } = looksAt(wanted);
      return held(x, y, THREE.MathUtils.clamp(wanted.distance, distances.min, distances.max));
    },
  };
}
