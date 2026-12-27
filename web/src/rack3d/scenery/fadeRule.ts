/**
 * What of the room is seen, so that none of it covers a rack or a device: a wall the camera looks through goes with all
 * that is fixed to it, as in a doll's house, and a thing goes while its outline in the picture lies over that of one of
 * them and it is nearer to the camera. What is on the desk never fades and has no part here.
 */
import * as THREE from 'three';

export type Wall = 'back' | 'left' | 'right' | 'front';

/** What a thing of the room fades for. */
export type Fading = {
  /** It is fixed to this wall. */
  wall?: Wall;
  /** It can stand between the camera and what is on the desk. */
  sight?: boolean;
  /** It hangs over the desk with its underside this high. */
  under?: number;
};

export type RoomWalls = { minX: number; maxX: number; minZ: number; maxZ: number };

/** A wall goes over this way as the camera passes it, what hangs over the desk over that way below it. */
const PAST_WALL = 150,
  BELOW = 250;
/**
 * A thing goes once its outline reaches this far into another's, and is back only when it is this far clear of it, so
 * that it does not blink at the edge. Both are parts of the distance from the camera, about 8 and 16 pixels.
 */
const INTO = 0.006,
  CLEAR = 0.012;

const part = (value: number) => THREE.MathUtils.clamp(value, 0, 1);

/** How much is seen of what fades by where the camera stands: what is on a wall, and what hangs over the desk. */
export function placedOpacity({ wall, under }: Fading, eye: THREE.Vector3, room: RoomWalls): number {
  const inside = wall
    ? {
        back: eye.z - room.minZ,
        front: room.maxZ - eye.z,
        left: eye.x - room.minX,
        right: room.maxX - eye.x,
      }[wall]
    : 0;
  return Math.min(part(1 + inside / PAST_WALL), under === undefined ? 1 : part((under - eye.y) / BELOW));
}

type Point = readonly [number, number];
type Outline = { points: Point[]; depth: number };

const corner = new THREE.Vector3();

/** The turn from `a` to `b` around `from`, positive to the left. */
const turn = (from: Point, a: Point, b: Point) =>
  (a[0] - from[0]) * (b[1] - from[1]) - (a[1] - from[1]) * (b[0] - from[0]);

/** The outline a box has in the picture of a camera that `view` takes the world into, and how far its middle is. */
function outlineOf(box: THREE.Box3, view: THREE.Matrix4): Outline {
  const seen: Point[] = [];
  for (let index = 0; index < 8; index += 1) {
    corner
      .set(index & 1 ? box.max.x : box.min.x, index & 2 ? box.max.y : box.min.y, index & 4 ? box.max.z : box.min.z)
      .applyMatrix4(view);
    // What is beside or behind the camera is put far out to its side.
    const depth = Math.max(-corner.z, 100);
    seen.push([corner.x / depth, corner.y / depth]);
  }
  seen.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (points: readonly Point[]) => {
    const hull: Point[] = [];
    for (const point of points) {
      while (hull.length > 1 && turn(hull.at(-2)!, hull.at(-1)!, point) <= 0) hull.pop();
      hull.push(point);
    }
    return hull.slice(0, -1);
  };
  return {
    points: [...half(seen), ...half(seen.toReversed())],
    depth: -box.getCenter(corner).applyMatrix4(view).z,
  };
}

/** How far two convex outlines reach into each other; less than zero by as far as they are apart. */
function reach(one: readonly Point[], other: readonly Point[]): number {
  let least = Infinity;
  for (const points of [one, other])
    for (let index = 0; index < points.length; index += 1) {
      const [ax, ay] = points[index]!,
        [bx, by] = points[(index + 1) % points.length]!,
        length = Math.hypot(bx - ax, by - ay);
      if (!length) continue;
      const along = ([x, y]: Point) => (x * (by - ay) - y * (bx - ax)) / length,
        a = one.map(along),
        b = other.map(along);
      least = Math.min(least, Math.min(Math.max(...a), Math.max(...b)) - Math.max(Math.min(...a), Math.min(...b)));
    }
  return least;
}

/** Whether a thing that takes up `box` is to be gone for covering any of `content`; `was` is whether it is gone now. */
export function covers(view: THREE.Matrix4, box: THREE.Box3, content: readonly THREE.Box3[], was: boolean): boolean {
  const thing = outlineOf(box, view);
  return content.some(item => {
    const other = outlineOf(item, view);
    return thing.depth < other.depth && reach(thing.points, other.points) > (was ? -CLEAR : INTO);
  });
}
