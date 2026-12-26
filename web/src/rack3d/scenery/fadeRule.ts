/**
 * How much is seen of what belongs to the room, so that none of it stands between the camera and the desk: a wall the
 * camera looks through goes with all that is fixed to it, as in a doll's house, and whatever stands in the line of sight
 * goes while it is in it. What is on the desk never fades and has no part here.
 */
import * as THREE from 'three';

export type Wall = 'back' | 'left' | 'right' | 'front';

/** What a thing of the room fades for. */
export type Fading = {
  /** It is fixed to this wall. */
  wall?: Wall;
  /** It can stand between the camera and the desk. */
  sight?: boolean;
  /** It hangs over the desk with its underside this high. */
  under?: number;
};

export type Surroundings = {
  room: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** The desk and what stands on it: what has to stay in sight. */
  subject: THREE.Box3;
};

/** A wall goes over this way as the camera passes it, what hangs over the desk over that way below it. */
const PAST_WALL = 150,
  BELOW = 250;
/** In the picture, this far into the subject (as part of the distance) and this far before it (mm) a thing is gone. */
const INTO = 0.06,
  BEFORE = 250;

const part = (value: number) => THREE.MathUtils.clamp(value, 0, 1);

/** How far inside the room the camera is from a wall. */
const inside = (wall: Wall, eye: THREE.Vector3, { room }: Surroundings) =>
  ({
    back: eye.z - room.minZ,
    front: room.maxZ - eye.z,
    left: eye.x - room.minX,
    right: room.maxX - eye.x,
  })[wall];

const corner = new THREE.Vector3(),
  forward = new THREE.Vector3(),
  right = new THREE.Vector3(),
  up = new THREE.Vector3(),
  middle = new THREE.Vector3();

/** The rectangle a box takes in the picture of a camera at `eye` that looks along `forward`, and how far its middle is. */
function seen(box: THREE.Box3, eye: THREE.Vector3) {
  const outline = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity, depth: 0 };
  for (let index = 0; index < 8; index += 1) {
    corner
      .set(
        index & 1 ? box.max.x : box.min.x,
        index & 2 ? box.max.y : box.min.y,
        index & 4 ? box.max.z : box.min.z,
      )
      .sub(eye);
    // What is beside or behind the camera is put far out to its side.
    const depth = Math.max(corner.dot(forward), 100),
      x = corner.dot(right) / depth,
      y = corner.dot(up) / depth;
    outline.left = Math.min(outline.left, x);
    outline.right = Math.max(outline.right, x);
    outline.bottom = Math.min(outline.bottom, y);
    outline.top = Math.max(outline.top, y);
  }
  outline.depth = box.getCenter(middle).sub(eye).dot(forward);
  return outline;
}

/** How much a thing covers of the subject, 0 to 1. */
function covering(box: THREE.Box3, eye: THREE.Vector3, subject: THREE.Box3): number {
  subject.getCenter(forward).sub(eye).normalize();
  right.crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize();
  up.crossVectors(right, forward);
  const one = seen(box, eye),
    other = seen(subject, eye);
  const overlap = Math.min(
    Math.min(one.right, other.right) - Math.max(one.left, other.left),
    Math.min(one.top, other.top) - Math.max(one.bottom, other.bottom),
  );
  return part(overlap / INTO) * part((other.depth - one.depth) / BEFORE);
}

/** The opacity of a thing that takes up `box`, seen by a camera at `eye` that looks at `target`. */
export function opacityOf(
  { wall, sight, under }: Fading,
  box: THREE.Box3,
  eye: THREE.Vector3,
  target: THREE.Vector3,
  surroundings: Surroundings,
): number {
  let opacity = wall ? part(1 + inside(wall, eye, surroundings) / PAST_WALL) : 1;
  if (under !== undefined) opacity = Math.min(opacity, part((under - eye.y) / BELOW));
  // What the camera looks at is not in its way.
  if (sight && !box.containsPoint(target)) opacity = Math.min(opacity, 1 - covering(box, eye, surroundings.subject));
  return opacity;
}
