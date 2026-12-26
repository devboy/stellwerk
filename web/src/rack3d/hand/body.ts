import * as THREE from 'three';
import { springStep, type Moving, type Spring } from '../../design/motion.ts';

/** Where the hand is to be, seen from the camera: the pointer as a direction, how far away, and how what it holds is turned at rest. */
export type HandAim = {
  /** Right and up for each millimetre ahead. */
  across: number;
  up: number;
  depth: number;
  turn: THREE.Quaternion;
};

/**
 * The point where something is held, and how it is turned around that point. The point is under the pointer at all times;
 * only what was off when it was taken closes in, without going past. Movement tilts what hangs there, and it springs back.
 */
export type HandBody = {
  /** Sets off from where the held point is seen now. */
  take(point: THREE.Vector3, turn: THREE.Quaternion, aim: HandAim): void;
  /** Moves on. Returns whether anything moved. */
  step(seconds: number, aim: HandAim, weight: number, lever: number, animated: boolean): boolean;
  /** Where the held point is, in the camera's space. */
  readonly point: THREE.Vector3;
  readonly turn: THREE.Quaternion;
};

const CATCH: Spring = { response: 0.24, damping: 1 };
const DEPTH: Spring = { response: 0.3, damping: 1 };
const SWAY: Spring = { response: 0.42, damping: 0.62 };
/** Seconds it takes to turn most of the way. */
const TURNING = 0.07;
/** Radians for each millimetre a second, and at most. The far side of what is held falls behind the movement. */
const TILT = { yaw: 1.4e-4, pitch: 1.2e-4, roll: 1.1e-4 },
  MOST = { yaw: 0.16, pitch: 0.13, roll: 0.09 };

const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));
const still = (): Moving => ({ value: 0, speed: 0 });
const AXES = { right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0), ahead: new THREE.Vector3(0, 0, 1) };

export function createHandBody(): HandBody {
  const off = { across: still(), up: still() },
    depth: Moving = still(),
    sway = { yaw: still(), pitch: still(), roll: still() };
  const point = new THREE.Vector3(),
    turn = new THREE.Quaternion(),
    base = new THREE.Quaternion(),
    tilt = new THREE.Quaternion();
  let last: { across: number; up: number } | null = null;

  const place = ({ across, up }: HandAim) => {
    point.set((across + off.across.value) * depth.value, (up + off.up.value) * depth.value, -depth.value);
    turn.copy(base);
    for (const [axis, moving] of [
      [AXES.right, sway.pitch],
      [AXES.up, sway.yaw],
      [AXES.ahead, sway.roll],
    ] as const) {
      if (moving.value) turn.premultiply(tilt.setFromAxisAngle(axis, moving.value));
    }
  };

  return {
    point,
    turn,
    take(from, fromTurn, aim) {
      depth.value = Math.max(1, -from.z);
      depth.speed = 0;
      Object.assign(off.across, { value: from.x / depth.value - aim.across, speed: 0 });
      Object.assign(off.up, { value: from.y / depth.value - aim.up, speed: 0 });
      for (const moving of Object.values(sway)) Object.assign(moving, still());
      base.copy(fromTurn);
      last = { across: aim.across, up: aim.up };
      place(aim);
    },
    step(seconds, aim, weight, lever, animated) {
      if (!animated) {
        Object.assign(depth, { value: aim.depth, speed: 0 });
        for (const moving of [...Object.values(off), ...Object.values(sway)]) Object.assign(moving, still());
        base.copy(aim.turn);
        last = null;
        place(aim);
        return false;
      }
      const speed =
        last && seconds > 0
          ? {
              across: ((aim.across - last.across) * depth.value) / seconds,
              up: ((aim.up - last.up) * depth.value) / seconds,
            }
          : { across: 0, up: 0 };
      last = { across: aim.across, up: aim.up };
      // What is heavier follows later and tilts less.
      const slow = Math.sqrt(weight),
        heavy = (spring: Spring) => ({ response: spring.response * slow, damping: spring.damping });
      let moving = [
        springStep(off.across, 0, heavy(CATCH), seconds, 0.1),
        springStep(off.up, 0, heavy(CATCH), seconds, 0.1),
        springStep(depth, aim.depth, heavy(DEPTH), seconds, 100),
        springStep(sway.yaw, clamp((-speed.across * TILT.yaw) / weight, MOST.yaw), heavy(SWAY), seconds, 10),
        springStep(sway.pitch, clamp((speed.up * TILT.pitch) / weight, MOST.pitch), heavy(SWAY), seconds, 10),
        springStep(sway.roll, clamp((-speed.across * TILT.roll * lever) / weight, MOST.roll), heavy(SWAY), seconds, 10),
      ].some(Boolean);
      const left = base.angleTo(aim.turn);
      if (left > 1e-3) {
        base.slerp(aim.turn, 1 - Math.exp(-seconds / (TURNING * slow)));
        moving = true;
      } else base.copy(aim.turn);
      place(aim);
      return moving || speed.across !== 0 || speed.up !== 0;
    },
  };
}
