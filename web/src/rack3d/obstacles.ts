import * as THREE from 'three';
import type { Point3 } from '../hardware/rope.ts';
import { createBoxGrid, type BoxGrid } from './boxGrid.ts';
import type { ProfilePoint } from './cabinetProfile.ts';
import type { SurfaceRect } from './workspaceLayout.ts';

/** Something solid that cables rest on. Moves a point that entered it, padded by the radius, to the nearest free spot. */
export type Obstacle = { pushOut(point: Point3, radius: number): void };

/** A solid that knows how far it reaches: it never moves a point of this radius that is outside its bounds. */
export type BoundedObstacle = Obstacle & { bounds(radius: number): THREE.Box3 };

/** About as far as a small solid and a cable beside it reach. */
const CELL_MM = 32;

/**
 * Many small solids as one. It moves a point as all of them would, one after the other in the order given, but asks only
 * those near it.
 */
export function amongNeighbours(solids: readonly BoundedObstacle[]): Obstacle {
  /** By the radius, which the bounds go by. */
  const grids = new Map<number, BoxGrid>();
  return {
    pushOut(point, radius) {
      let grid = grids.get(radius);
      if (!grid) {
        const bounds = solids.map(solid => solid.bounds(radius));
        grids.set(radius, (grid = createBoxGrid(bounds, CELL_MM)));
      }
      let near = grid.near(point);
      for (let at = 0; at < near.length; at += 1) {
        const index = near[at]!,
          { x, y, z } = point;
        solids[index]!.pushOut(point, radius);
        if (point.x === x && point.y === y && point.z === z) continue;
        // It is somewhere else now, among others: on with those there that have not had their turn.
        near = grid.near(point);
        at = -1;
        while (at + 1 < near.length && near[at + 1]! <= index) at += 1;
      }
    },
  };
}

/** Everything below a horizontal surface. Points beyond its edge fall freely past it. */
export function tabletop(area: SurfaceRect, topY: number): Obstacle {
  return {
    pushOut(point, radius) {
      if (
        point.y >= topY + radius ||
        point.x < area.minX ||
        point.x > area.maxX ||
        point.z < area.minZ ||
        point.z > area.maxZ
      )
        return;
      point.y = topY + radius;
    },
  };
}

const UNMOVED = new THREE.Matrix4();

/** A solid that was described in the frame of something that stands at `at` in the world. */
export function solidAt(solid: Obstacle, at: THREE.Matrix4): Obstacle {
  if (at.equals(UNMOVED)) return solid;
  const matrix = at.clone(),
    back = at.clone().invert(),
    there = new THREE.Vector3(),
    was = new THREE.Vector3();
  return {
    pushOut(point, radius) {
      there.set(point.x, point.y, point.z).applyMatrix4(back);
      was.copy(there);
      solid.pushOut(there, radius);
      // What was not moved keeps every bit of itself.
      if (there.equals(was)) return;
      there.applyMatrix4(matrix);
      point.x = there.x;
      point.y = there.y;
      point.z = there.z;
    },
  };
}

function insideOutline(outline: readonly ProfilePoint[], y: number, z: number) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[i]!,
      b = outline[j]!;
    if (a.z > z !== b.z > z && y < ((b.y - a.y) * (z - a.z)) / (b.z - a.z) + a.y) inside = !inside;
  }
  return inside;
}

/**
 * A side profile in Y/Z extruded along X, such as the case or a box on the desk. Face padding keeps cables off the
 * profile itself, where knobs stand, but not off the flat ends.
 */
export function extrudedSolid(outline: readonly ProfilePoint[], minX: number, maxX: number, facePadding = 0): Obstacle {
  const nearest = { y: 0, z: 0, distance: 0 };
  const ys = outline.map(point => point.y),
    zs = outline.map(point => point.z);
  const minY = Math.min(...ys),
    maxY = Math.max(...ys),
    minZ = Math.min(...zs),
    maxZ = Math.max(...zs);
  const findNearest = (y: number, z: number) => {
    nearest.distance = Infinity;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const a = outline[j]!,
        b = outline[i]!;
      const dy = b.y - a.y,
        dz = b.z - a.z,
        lengthSq = dy * dy + dz * dz;
      if (lengthSq < 1e-9) continue;
      const t = Math.min(1, Math.max(0, ((y - a.y) * dy + (z - a.z) * dz) / lengthSq));
      const py = a.y + dy * t,
        pz = a.z + dz * t,
        distance = Math.hypot(y - py, z - pz);
      if (distance < nearest.distance) {
        nearest.y = py;
        nearest.z = pz;
        nearest.distance = distance;
      }
    }
  };
  return {
    pushOut(point, radius) {
      const depth = radius + facePadding;
      if (
        point.x <= minX - radius ||
        point.x >= maxX + radius ||
        point.y <= minY - depth ||
        point.y >= maxY + depth ||
        point.z <= minZ - depth ||
        point.z >= maxZ + depth
      )
        return;
      const inside = insideOutline(outline, point.y, point.z);
      findNearest(point.y, point.z);
      if (!inside && nearest.distance >= depth) return;
      const escapeProfile = inside ? nearest.distance + depth : depth - nearest.distance;
      const escapeLeft = point.x - (minX - radius),
        escapeRight = maxX + radius - point.x;
      if (Math.min(escapeLeft, escapeRight) < escapeProfile) {
        point.x = escapeLeft < escapeRight ? minX - radius : maxX + radius;
        return;
      }
      const sign = inside ? 1 : -1;
      const dy = (nearest.y - point.y) * sign,
        dz = (nearest.z - point.z) * sign;
      const length = Math.hypot(dy, dz) || 1;
      point.y = nearest.y + (dy / length) * depth;
      point.z = nearest.z + (dz / length) * depth;
    },
  };
}

export function boxSolid(area: SurfaceRect, bottomY: number, topY: number): Obstacle {
  return extrudedSolid(
    [
      { y: bottomY, z: area.minZ },
      { y: topY, z: area.minZ },
      { y: topY, z: area.maxZ },
      { y: bottomY, z: area.maxZ },
    ],
    area.minX,
    area.maxX,
  );
}

/** Rounding may let a point count as inside this far beyond where it mathematically is. */
const ROUNDING_MM = 1e-6;

/** A round bar with rounded ends, such as a plug that sticks out of a panel. */
export function barSolid(from: THREE.Vector3, to: THREE.Vector3, thickness: number): BoundedObstacle {
  const x = to.x - from.x,
    y = to.y - from.y,
    z = to.z - from.z,
    lengthSq = x * x + y * y + z * z || 1;
  return {
    bounds: radius => new THREE.Box3().setFromPoints([from, to]).expandByScalar(thickness + radius + ROUNDING_MM),
    pushOut(point, radius) {
      const dx = point.x - from.x,
        dy = point.y - from.y,
        dz = point.z - from.z,
        clear = thickness + radius;
      const part = Math.min(1, Math.max(0, (dx * x + dy * y + dz * z) / lengthSq));
      const offX = dx - x * part,
        offY = dy - y * part,
        offZ = dz - z * part,
        distance = Math.hypot(offX, offY, offZ);
      if (distance >= clear || distance < 1e-6) return;
      const scale = clear / distance - 1;
      point.x += offX * scale;
      point.y += offY * scale;
      point.z += offZ * scale;
    },
  };
}
