import * as THREE from 'three';
import {
  directionOf,
  eased,
  lowestPitch,
  PITCH_LIMIT,
  reachable,
  roundToFront,
  YAW_LIMIT,
  type CameraLimits,
} from './cameraLimits.ts';

export type CameraPose = { target: THREE.Vector3; yaw: number; pitch: number; distance: number; fov: number };

/** The part of the picture to fill. `raise` is how far above the middle of the picture it lies, as a part of its height. */
export type FreeArea = { width: number; height: number; aside?: number; raise?: number };

/** An orbiting camera described by what it looks at and from where. Every change is reported once through onChange. */
export type CameraRig = {
  camera: THREE.PerspectiveCamera;
  pose(): CameraPose;
  setPose(pose: CameraPose): void;
  /** What the user does from now on stays within these limits; a pose that is set doesn't have to. */
  limitTo(limits: CameraLimits | null): void;
  /** The nearest pose within the limits. */
  within(pose: CameraPose): CameraPose;
  /** Turns by a way on the screen. The same part of the picture is the same turn on every screen. */
  orbit(dx: number, dy: number, viewportHeight: number): void;
  pan(dx: number, dy: number, viewportHeight: number): void;
  zoom(delta: number): void;
  setAspect(aspect: number): void;
  /** The pose that looks at a box from a direction, backed off until all of it fits. `free` is the part of the width and height that it may fill; `aside` is the part at the right that is covered. */
  framing(
    bounds: THREE.Box3 | readonly THREE.Vector3[],
    view: { yaw: number; pitch: number; margin: number },
    free?: FreeArea,
  ): CameraPose;
  /** Pointer slop in world units per unit of distance, for a tolerance given in pixels. */
  pixelReach(pixels: number, viewportHeight: number): number;
};

const RACK_FOV = 38;
/** Radians for a way as long as the picture is high, and the most that scrolling turns the camera, for each unit of the wheel. */
const TURN = { yaw: 1.9, pitch: 1.5, perScroll: 0.0008 };
/** This far before a limit the camera begins to slow down. */
const SOFT = { turn: 0.35, way: 90 };
/** Through a longer lens than this the camera stands far back, with nothing before it for most of the way. */
const LONG_LENS = 18;
const DISTANCE = { min: 130, max: 5200 };

/**
 * How far to step to the right so that the box appears in the middle of the uncovered part. Its near side moves further
 * across the picture than its far side, so the step follows from what is seen, not from the centre of the box.
 */
function sidestep(
  corners: readonly { across: number; depth: number }[],
  distance: number,
  tanHorizontal: number,
  covered: number,
): number {
  let step = 0;
  for (let round = 0; round < 8; round += 1) {
    const seen = corners.map(({ across, depth }) => (across - step) / (tanHorizontal * (distance - depth)));
    step += ((Math.min(...seen) + Math.max(...seen)) / 2 + covered) * tanHorizontal * distance;
  }
  return step;
}

export const boxCorners = ({ min, max }: THREE.Box3) =>
  [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new THREE.Vector3(x, y, z))));

/** The middle of what is seen of these points, so that nothing is wasted on one side of the picture. */
function seenMiddle(points: readonly THREE.Vector3[], right: THREE.Vector3, up: THREE.Vector3): THREE.Vector3 {
  const center = new THREE.Box3().setFromPoints([...points]).getCenter(new THREE.Vector3());
  for (const axis of [right, up]) {
    const at = points.map(point => point.dot(axis));
    center.addScaledVector(axis, (Math.min(...at) + Math.max(...at)) / 2 - center.dot(axis));
  }
  return center;
}

const EVERYWHERE = new THREE.Box3(new THREE.Vector3().setScalar(-Infinity), new THREE.Vector3().setScalar(Infinity));

export function createCameraRig(onChange: () => void): CameraRig {
  const camera = new THREE.PerspectiveCamera(RACK_FOV, 1, 20, 14000);
  let current: CameraPose = { target: new THREE.Vector3(), yaw: 0.34, pitch: 0.28, distance: 1220, fov: RACK_FOV };

  let limits: CameraLimits | null = null;
  const lowest = (pose: CameraPose) => (limits ? lowestPitch(pose, limits) : -PITCH_LIMIT);
  /** Goes there, or as far as it can. */
  const go = (next: Partial<CameraPose>) => {
    const wanted = { ...current, ...next };
    current = limits ? reachable(current, wanted, limits) : wanted;
  };
  /** What brings the camera nearer to the desk lets it look down more, instead of into it. */
  const goAbove = (next: Partial<CameraPose>) => {
    const wanted = { ...current, ...next };
    go({ ...next, pitch: Math.max(current.pitch, lowest(wanted)) });
  };
  const apply = () => {
    current.pitch = THREE.MathUtils.clamp(current.pitch, -PITCH_LIMIT, PITCH_LIMIT);
    camera.position.copy(directionOf(current)).multiplyScalar(current.distance).add(current.target);
    camera.lookAt(current.target);
    camera.fov = current.fov;
    // Panel layers sit a few hundredths of a millimetre apart; a near plane that follows the camera keeps them stable.
    camera.near =
      current.fov < LONG_LENS ? current.distance * 0.6 : THREE.MathUtils.clamp(current.distance * 0.03, 4, 60);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    onChange();
  };

  return {
    camera,
    pose: () => ({ ...current, target: current.target.clone() }),
    setPose(pose) {
      current = { ...pose, target: pose.target.clone() };
      apply();
    },
    limitTo(next) {
      limits = next;
    },
    within(pose) {
      if (!limits) return pose;
      const target = pose.target.clone().clamp(limits.around.min, limits.around.max),
        kept = { ...pose, target, yaw: THREE.MathUtils.clamp(pose.yaw, -YAW_LIMIT, YAW_LIMIT) };
      return reachable(
        current,
        { ...kept, pitch: THREE.MathUtils.clamp(pose.pitch, lowest(kept), PITCH_LIMIT) },
        limits,
      );
    },
    orbit(dx, dy, viewportHeight) {
      const part = 1 / Math.max(viewportHeight, 1),
        yaw = current.yaw - Math.round(current.yaw / (2 * Math.PI)) * 2 * Math.PI,
        side = limits ? YAW_LIMIT : Infinity;
      current = { ...current, yaw };
      // One after the other, so that what stops one doesn't stop the other.
      go({ yaw: eased(yaw, -dx * part * TURN.yaw, -side, side, SOFT.turn) });
      go({ pitch: eased(current.pitch, dy * part * TURN.pitch, lowest(current), PITCH_LIMIT, SOFT.turn) });
      apply();
    },
    pan(dx, dy, viewportHeight) {
      const scale =
        (2 * current.distance * Math.tan(THREE.MathUtils.degToRad(current.fov / 2))) / Math.max(viewportHeight, 1);
      const { min, max } = limits?.around ?? EVERYWHERE,
        across = current.target.clone();
      across.x = eased(across.x, -dx * scale * Math.cos(current.yaw), min.x, max.x, SOFT.way);
      across.z = eased(across.z, dx * scale * Math.sin(current.yaw), min.z, max.z, SOFT.way);
      go({ target: across });
      goAbove({ target: current.target.clone().setY(eased(current.target.y, dy * scale, min.y, max.y, SOFT.way)) });
      apply();
    },
    zoom(delta) {
      const farthest = Math.max(limits?.farthest ?? DISTANCE.max, current.distance),
        distance = THREE.MathUtils.clamp(current.distance * Math.exp(delta * 0.001), DISTANCE.min, farthest);
      if (limits) {
        const round = roundToFront({ ...current, distance }, limits).yaw - current.yaw,
          most = Math.abs(delta) * TURN.perScroll;
        go({ yaw: current.yaw + THREE.MathUtils.clamp(round, -most, most) });
      }
      goAbove({ distance });
      apply();
    },
    setAspect(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    framing(bounds, { yaw, pitch, margin }, free: FreeArea = { width: 1, height: 1 }) {
      const toward = directionOf({ yaw, pitch }),
        forward = toward.clone().negate();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, forward).normalize();
      const points = bounds instanceof THREE.Box3 ? boxCorners(bounds) : bounds,
        center = seenMiddle(points, right, up);
      const tanVertical = Math.tan(THREE.MathUtils.degToRad(RACK_FOV / 2)),
        tanHorizontal = tanVertical * Math.max(camera.aspect, 0.1);
      const corners: { across: number; along: number; depth: number }[] = [];
      for (const point of points) {
        const corner = point.clone().sub(center);
        corners.push({ across: corner.dot(right), along: corner.dot(up), depth: corner.dot(toward) });
      }
      const required = Math.max(
        ...corners.map(
          ({ across, along, depth }) =>
            depth +
            Math.max(Math.abs(across) / (tanHorizontal * free.width), Math.abs(along) / (tanVertical * free.height)),
        ),
      );
      const distance = Math.max(DISTANCE.min, required * margin);
      center
        .addScaledVector(right, sidestep(corners, distance, tanHorizontal, free.aside ?? 0))
        .addScaledVector(up, -(free.raise ?? 0) * 2 * tanVertical * distance);
      return { target: center, yaw, pitch, distance, fov: RACK_FOV };
    },
    pixelReach: (pixels, viewportHeight) =>
      (2 * Math.tan(THREE.MathUtils.degToRad(current.fov / 2)) * pixels) / Math.max(viewportHeight, 1),
  };
}
