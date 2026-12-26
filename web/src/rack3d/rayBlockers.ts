import { Matrix4, Ray } from 'three';
import type { ProfilePoint } from './cabinetProfile.ts';
import type { SurfaceRect } from './workspaceLayout.ts';

/** Distance along the ray to the first surface of a solid, or Infinity. Used instead of testing its triangles. */
export type RayBlocker = (ray: Ray) => number;

const UNMOVED = new Matrix4();

/** A blocker that was described in the frame of something that stands at `at` in the world. */
export function blockerAt(blocker: RayBlocker, at: Matrix4): RayBlocker {
  if (at.equals(UNMOVED)) return blocker;
  const back = at.clone().invert(),
    local = new Ray();
  // Neither turning nor moving changes how far away something is.
  return ray => blocker(local.copy(ray).applyMatrix4(back));
}

type Axes = { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number };

function slabDistance({ ox, oy, oz, dx, dy, dz }: Axes, half: { x: number; y: number; z: number }): number {
  let near = -Infinity,
    far = Infinity;
  for (const [origin, direction, limit] of [
    [ox, dx, half.x],
    [oy, dy, half.y],
    [oz, dz, half.z],
  ] as const) {
    if (Math.abs(direction) < 1e-12) {
      if (Math.abs(origin) > limit) return Infinity;
      continue;
    }
    const a = (-limit - origin) / direction,
      b = (limit - origin) / direction;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far && near > 0 ? near : Infinity;
}

/** A box turned about the vertical axis. */
export function turnedBoxBlocker(
  center: { x: number; y: number; z: number },
  size: { x: number; y: number; z: number },
  yaw = 0,
): RayBlocker {
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  const half = { x: size.x / 2, y: size.y / 2, z: size.z / 2 };
  return ({ origin, direction }) => {
    const x = origin.x - center.x,
      z = origin.z - center.z;
    return slabDistance(
      {
        ox: x * cos - z * sin,
        oy: origin.y - center.y,
        oz: x * sin + z * cos,
        dx: direction.x * cos - direction.z * sin,
        dy: direction.y,
        dz: direction.x * sin + direction.z * cos,
      },
      half,
    );
  };
}

export function slabBlocker(area: SurfaceRect, bottomY: number, topY: number): RayBlocker {
  return turnedBoxBlocker(
    { x: (area.minX + area.maxX) / 2, y: (bottomY + topY) / 2, z: (area.minZ + area.maxZ) / 2 },
    { x: area.maxX - area.minX, y: topY - bottomY, z: area.maxZ - area.minZ },
  );
}

/** A side profile in Y/Z extruded along X. */
export function extrusionBlocker(outline: readonly ProfilePoint[], minX: number, maxX: number): RayBlocker {
  return ({ origin, direction }) => {
    let nearest = Infinity;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const a = outline[j]!,
        b = outline[i]!;
      const edgeY = b.y - a.y,
        edgeZ = b.z - a.z;
      const determinant = direction.y * edgeZ - direction.z * edgeY;
      if (Math.abs(determinant) < 1e-12) continue;
      const dy = a.y - origin.y,
        dz = a.z - origin.z;
      const t = (dy * edgeZ - dz * edgeY) / determinant;
      const along = (dy * direction.z - dz * direction.y) / determinant;
      if (t <= 0 || t >= nearest || along < 0 || along > 1) continue;
      const x = origin.x + direction.x * t;
      if (x >= minX && x <= maxX) nearest = t;
    }
    if (Math.abs(direction.x) > 1e-12)
      for (const x of [minX, maxX]) {
        const t = (x - origin.x) / direction.x;
        if (t <= 0 || t >= nearest) continue;
        const y = origin.y + direction.y * t,
          z = origin.z + direction.z * t;
        let inside = false;
        for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
          const a = outline[i]!,
            b = outline[j]!;
          if (a.z > z !== b.z > z && y < ((b.y - a.y) * (z - a.z)) / (b.z - a.z) + a.y) inside = !inside;
        }
        if (inside) nearest = t;
      }
    return nearest;
  };
}
