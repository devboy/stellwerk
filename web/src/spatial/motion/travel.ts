import * as THREE from 'three';
import { mixPose, type Pose } from './pose.ts';

/** The stretch of a whole movement in which one module moves. */
export type Timing = { start: number; end: number };
export const ALL_ALONG: Timing = { start: 0, end: 1 };

const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

/** Sets off gently and takes its time to arrive, like something heavy that is let go of. */
export const glide = (t: number) => smooth(clamp(t) ** 0.72);

/** How far through its own stretch a module is, from 0 to 1. */
export const within = ({ start, end }: Timing, progress: number) =>
  clamp((progress - start) / Math.max(1e-6, end - start));

/** How far a module comes straight out of its place before it goes anywhere else. */
const PULL_OUT_MM = 46;
const PULL_OUT_PART = 0.34,
  SETS_OFF_AT = 0.12;

const straightOut = new THREE.Vector3();

/** Where a module is on its way from one pose to another. The same `part` always gives the same place. */
export function travel(into: Pose, from: Pose, to: Pose, part: number): Pose {
  if (part <= 0) return mixPose(into, from, to, 0);
  if (part >= 1) return mixPose(into, from, to, 1);
  const away = glide((part - SETS_OFF_AT) / (1 - SETS_OFF_AT));
  mixPose(into, from, to, away);
  straightOut.set(0, 0, 1).applyQuaternion(from.quaternion);
  into.position.addScaledVector(straightOut, PULL_OUT_MM * smooth(clamp(part / PULL_OUT_PART)) * (1 - away));
  return into;
}

/** Lets modules set off one after another. Large ones are heavier and take longer. */
export function cascade(ids: readonly string[], weightOf: (id: string) => number): Map<string, Timing> {
  const SPREAD = 0.42,
    LIGHT = 0.46,
    HEAVY = 0.58,
    last = Math.max(1, ids.length - 1);
  return new Map(
    ids.map((id, index) => {
      const start = (SPREAD * index) / last;
      return [id, { start, end: Math.min(1, start + LIGHT + (HEAVY - LIGHT) * clamp(weightOf(id))) }];
    }),
  );
}
