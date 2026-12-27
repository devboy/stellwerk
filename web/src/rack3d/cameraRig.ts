import * as THREE from 'three';
import { ANYWHERE, directionOf, DISTANCE, PITCH_LIMIT, type CameraLimits } from './cameraLimits.ts';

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
  /** The same look in another free part of the picture: a shape wholly in sight stays in sight, a closer look only moves along. */
  makeRoom(pose: CameraPose, from: FreeArea, to: FreeArea, shape: THREE.Box3): CameraPose;
  /** Pointer slop in world units per unit of distance, for a tolerance given in pixels. */
  pixelReach(pixels: number, viewportHeight: number): number;
};

const RACK_FOV = 38;
/** Through a longer lens than this the camera stands far back, with nothing before it for most of the way. */
const LONG_LENS = 18;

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

/** The axes of the picture seen from a direction. */
function pictureAxes(view: { yaw: number; pitch: number }) {
  const toward = directionOf(view),
    right = new THREE.Vector3().crossVectors(toward.clone().negate(), new THREE.Vector3(0, 1, 0)).normalize(),
    up = new THREE.Vector3().crossVectors(toward, right).normalize();
  return { toward, right, up };
}

/** The middle of a free part of the picture, in the units the camera projects to. */
const middleOf = ({ aside = 0, raise = 0 }: FreeArea) => ({ x: -aside, y: 2 * raise });

/** The middle of what is seen of these points, so that nothing is wasted on one side of the picture. */
function seenMiddle(points: readonly THREE.Vector3[], right: THREE.Vector3, up: THREE.Vector3): THREE.Vector3 {
  const center = new THREE.Box3().setFromPoints([...points]).getCenter(new THREE.Vector3());
  for (const axis of [right, up]) {
    const at = points.map(point => point.dot(axis));
    center.addScaledVector(axis, (Math.min(...at) + Math.max(...at)) / 2 - center.dot(axis));
  }
  return center;
}

/**
 * The pose that looks at a box or at points from a direction, in a picture of this shape, backed off until all of it
 * fits in the free part.
 */
export function framePoints(
  bounds: THREE.Box3 | readonly THREE.Vector3[],
  { yaw, pitch, margin }: { yaw: number; pitch: number; margin: number },
  aspect: number,
  free: FreeArea = { width: 1, height: 1 },
): CameraPose {
  const { toward, right, up } = pictureAxes({ yaw, pitch });
  const points = bounds instanceof THREE.Box3 ? boxCorners(bounds) : bounds,
    center = seenMiddle(points, right, up);
  const tanVertical = Math.tan(THREE.MathUtils.degToRad(RACK_FOV / 2)),
    tanHorizontal = tanVertical * Math.max(aspect, 0.1);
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
}

export function createCameraRig(onChange: () => void): CameraRig {
  const camera = new THREE.PerspectiveCamera(RACK_FOV, 1, 20, 14000);
  let current: CameraPose = { target: new THREE.Vector3(), yaw: 0.34, pitch: 0.28, distance: 1220, fov: RACK_FOV };

  let limits = ANYWHERE;
  const place = () => {
    current.pitch = THREE.MathUtils.clamp(current.pitch, -PITCH_LIMIT, PITCH_LIMIT);
    camera.position.copy(directionOf(current)).multiplyScalar(current.distance).add(current.target);
    camera.lookAt(current.target);
    camera.fov = current.fov;
    // Panel layers sit a few hundredths of a millimetre apart; a near plane that follows the camera keeps them stable.
    camera.near =
      current.fov < LONG_LENS ? current.distance * 0.6 : THREE.MathUtils.clamp(current.distance * 0.03, 4, 60);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  // What is held is placed by the camera, also while the first picture is still being prepared.
  place();
  const apply = () => {
    place();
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
      limits = next ?? ANYWHERE;
    },
    within: pose => limits.within(current, pose),
    orbit(dx, dy, viewportHeight) {
      const part = 1 / Math.max(viewportHeight, 1);
      current = limits.turn(current, dx * part, dy * part);
      apply();
    },
    pan(dx, dy, viewportHeight) {
      const part = 1 / Math.max(viewportHeight, 1);
      current = limits.pan(current, dx * part, dy * part);
      apply();
    },
    zoom(delta) {
      current = limits.zoom(current, delta * 0.001);
      apply();
    },
    setAspect(aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    framing: (bounds, view, free) => framePoints(bounds, view, camera.aspect, free),
    makeRoom(pose, from, to, shape) {
      const { toward, right, up } = pictureAxes(pose);
      const tanVertical = Math.tan(THREE.MathUtils.degToRad(pose.fov / 2)),
        tanHorizontal = tanVertical * Math.max(camera.aspect, 0.1);
      const was = middleOf(from),
        now = middleOf(to);
      const seen = boxCorners(shape).map(corner => {
        const at = corner.sub(pose.target),
          depth = pose.distance - at.dot(toward);
        return depth > 0
          ? { x: at.dot(right) / (depth * tanHorizontal), y: at.dot(up) / (depth * tanVertical) }
          : { x: Infinity, y: Infinity };
      });
      const extent = (axis: 'x' | 'y') => {
        const all = seen.map(point => point[axis]),
          least = Math.min(...all),
          most = Math.max(...all);
        return { middle: (least + most) / 2, half: (most - least) / 2 };
      };
      const across = extent('x'),
        high = extent('y');
      const inSight =
        Math.abs(across.middle - was.x) + across.half <= from.width * 1.02 &&
        Math.abs(high.middle - was.y) + high.half <= from.height * 1.02;
      const scale = inSight ? Math.min(1, to.width / across.half, to.height / high.half) : 1,
        distance = pose.distance / scale;
      /** How far what is seen has to move on the picture. */
      const shift = (axis: 'x' | 'y', { middle, half }: { middle: number; half: number }, room: number) => {
        if (!inSight) return now[axis] - was[axis];
        const spare = Math.max(0, room - half * scale);
        return now[axis] + THREE.MathUtils.clamp(middle - was[axis], -spare, spare) - middle * scale;
      };
      const target = pose.target
        .clone()
        .addScaledVector(right, -shift('x', across, to.width) * tanHorizontal * distance)
        .addScaledVector(up, -shift('y', high, to.height) * tanVertical * distance);
      return { ...pose, target, distance };
    },
    pixelReach: (pixels, viewportHeight) =>
      (2 * Math.tan(THREE.MathUtils.degToRad(current.fov / 2)) * pixels) / Math.max(viewportHeight, 1),
  };
}
