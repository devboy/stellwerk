import * as THREE from 'three';
import { glide, TIMES } from '../../design/motion.ts';
import { apertureRadius, FOCAL_RANGE, verticalFov, type Lens } from '../darkroom/lens.ts';
import { direction, type View } from './shots.ts';

/** Moves the camera of the viewfinder, by hand or in one flight to another place. It knows nothing about drawing. */
export type Operator = {
  view(): View;
  /** Flies there, or is there at once. */
  go(view: View, animated: boolean): void;
  orbit(dxPx: number, dyPx: number): void;
  pan(dxPx: number, dyPx: number, heightPx: number, aspect: number): void;
  dolly(amount: number): void;
  setLens(change: Partial<Lens>): void;
  /** Continues a flight. Returns whether it goes on. */
  step(now: number): boolean;
};

const DISTANCE = { min: 70, max: 4200 };
const STEEPEST = 1.48;
const { lerp, clamp } = THREE.MathUtils;

type Orbit = { target: THREE.Vector3; yaw: number; pitch: number; distance: number; rollRad: number; lens: Lens };

const orbitOf = ({ stand: { eye, target, rollRad }, lens }: View): Orbit => {
  const away = eye.clone().sub(target),
    distance = Math.max(away.length(), 1);
  return {
    target: target.clone(),
    yaw: Math.atan2(away.x, away.z),
    pitch: Math.asin(clamp(away.y / distance, -1, 1)),
    distance,
    rollRad,
    lens,
  };
};
const viewOf = ({ target, yaw, pitch, distance, rollRad, lens }: Orbit): View => ({
  stand: { eye: direction({ yaw, pitch }).multiplyScalar(distance).add(target), target: target.clone(), rollRad },
  lens,
});

export function createOperator(start: View): Operator {
  let now = orbitOf(start),
    flight: { from: Orbit; to: Orbit; started: number | null } | null = null;
  const byHand = (change: () => void) => {
    flight = null;
    change();
  };
  return {
    view: () => viewOf(now),
    go(view, animated) {
      const to = orbitOf(view);
      if (!animated) {
        flight = null;
        now = to;
        return;
      }
      to.yaw += Math.round((now.yaw - to.yaw) / (2 * Math.PI)) * 2 * Math.PI;
      flight = { from: now, to, started: null };
    },
    orbit(dx, dy) {
      byHand(() => {
        now = { ...now, yaw: now.yaw - dx * 0.005, pitch: clamp(now.pitch + dy * 0.004, -0.2, STEEPEST) };
      });
    },
    pan(dx, dy, heightPx, aspect) {
      byHand(() => {
        const scale =
          (2 * now.distance * Math.tan(THREE.MathUtils.degToRad(verticalFov(now.lens.focalMm, aspect)) / 2)) /
          Math.max(1, heightPx);
        const towards = direction(now),
          right = new THREE.Vector3(Math.cos(now.yaw), 0, -Math.sin(now.yaw)),
          up = towards.clone().cross(right);
        now = {
          ...now,
          target: now.target
            .clone()
            .addScaledVector(right, -dx * scale)
            .addScaledVector(up, dy * scale),
        };
      });
    },
    dolly(amount) {
      byHand(() => {
        const distance = clamp(now.distance * Math.exp(amount), DISTANCE.min, DISTANCE.max);
        now = {
          ...now,
          distance,
          lens: { ...now.lens, focusMm: Math.max(40, now.lens.focusMm + distance - now.distance) },
        };
      });
    },
    setLens(change) {
      byHand(() => {
        now = {
          ...now,
          lens: {
            ...now.lens,
            ...change,
            focalMm: clamp(change.focalMm ?? now.lens.focalMm, FOCAL_RANGE.min, FOCAL_RANGE.max),
          },
        };
      });
    },
    step(time) {
      if (!flight) return false;
      const { from, to } = flight,
        part = glide((time - (flight.started ??= time)) / TIMES.travel);
      if (part >= 1) {
        now = to;
        flight = null;
        return false;
      }
      const focalMm = Math.exp(lerp(Math.log(from.lens.focalMm), Math.log(to.lens.focalMm), part)),
        radius = lerp(apertureRadius(from.lens), apertureRadius(to.lens), part);
      now = {
        target: from.target.clone().lerp(to.target, part),
        yaw: lerp(from.yaw, to.yaw, part),
        pitch: lerp(from.pitch, to.pitch, part),
        rollRad: lerp(from.rollRad, to.rollRad, part),
        distance: Math.exp(lerp(Math.log(from.distance), Math.log(to.distance), part)),
        // The opening changes along with the focal length, so the blur comes and goes evenly.
        lens: {
          focalMm,
          focusMm: lerp(from.lens.focusMm, to.lens.focusMm, part),
          stop: radius > 0.01 ? focalMm / radius / 2 : null,
        },
      };
      return true;
    },
  };
}
