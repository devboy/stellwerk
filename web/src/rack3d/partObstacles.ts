import type { Solid } from './cableExits.ts';
import * as THREE from 'three';
import { createBoxGrid } from './boxGrid.ts';
import { turnedBy } from '../hardware/controlFootprint.ts';
import { PANEL_FRONT_Z, type Bulk } from './hardwareParts.ts';
import type { Obstacle } from './obstacles.ts';
import type { PickPanel } from './picker.ts';

/** Parts lower than this are covered by the distance cables keep from panels anyway. */
const STANDS_OUT_MM = 5;
/** From the middle of a cable to what it lies against. */
const CABLE_GAP = 2.4;
/** Beside one part there may be the next, such as the ring around a double knob. */
const PASSES = 4;
/** About the size of a narrow panel's box. */
const CELL_MM = 64;

/** `around` is the box in the world that nothing outside of can be in a part, which most points are. */
type Panel = {
  around: THREE.Box3;
  world: THREE.Matrix4;
  inverse: THREE.Matrix4;
  width: number;
  height: number;
  lowest: number;
  highest: number;
  parts: readonly Bulk[];
};

/** Moves a point in panel space out of a part, over its top or past its side, whichever is nearer. */
function pushOutOfPart(point: THREE.Vector3, { x, y, base, volume }: Bulk): boolean {
  const top = base + volume.depth + CABLE_GAP - point.z,
    dx = point.x - x,
    dy = point.y - y;
  if (top <= 0) return false;
  if (volume.shape === 'round') {
    const away = Math.hypot(dx, dy),
      side = volume.width / 2 + CABLE_GAP - away;
    if (side <= 0) return false;
    if (top <= side || away < 1e-6) point.z += top;
    else {
      point.x += (dx / away) * side;
      point.y += (dy / away) * side;
    }
    return true;
  }
  // As the box sees it; out of its side, and that way turned back into panel space, which has Y up.
  const [across, along] = turnedBy(-volume.angleDeg, dx, dy);
  const sideX = volume.width / 2 + CABLE_GAP - Math.abs(across),
    sideY = volume.height / 2 + CABLE_GAP - Math.abs(along);
  if (sideX <= 0 || sideY <= 0) return false;
  if (top <= Math.min(sideX, sideY)) point.z += top;
  else {
    const [outX, outY] = turnedBy(
      volume.angleDeg,
      sideX < sideY ? Math.sign(across || 1) * sideX : 0,
      sideX < sideY ? 0 : Math.sign(along || 1) * sideY,
    );
    point.x += outX;
    point.y += outY;
  }
  return true;
}

/** The knobs, faders and switches that stand out, each as a round pin, for whatever has to keep clear of them. */
export function knobSolids(panels: Iterable<PickPanel>): Solid[] {
  return [...panels].flatMap(({ object, sites }) =>
    sites.flatMap(({ kind, x, y, base, volume }) => {
      if (kind !== 'control' || !volume || volume.depth <= STANDS_OUT_MM) return [];
      return {
        from: object.localToWorld(new THREE.Vector3(x, y, base)),
        to: object.localToWorld(new THREE.Vector3(x, y, base + volume.depth)),
        radius: Math.min(volume.width, volume.height) / 2,
      };
    }),
  );
}

/**
 * The knobs, faders, switches and keyboards that stand out of the panels, where they are now. World matrices must be
 * current. `index` says which panels may hold a point; which of them does is the same whatever it names besides.
 */
export function partSolids(panels: Iterable<PickPanel>, index: typeof createBoxGrid = createBoxGrid): Obstacle {
  const solid: Panel[] = [];
  for (const { object, width, height, sites, bulks = [] } of panels) {
    const parts = sites.flatMap(({ kind, x, y, base, volume }) =>
      kind === 'control' && volume && volume.depth > STANDS_OUT_MM ? [{ x, y, base, volume }] : [],
    );
    parts.push(...bulks);
    if (!parts.length) continue;
    // From the back of the panel, or as deep below it as the ground of a part.
    const lowest = Math.min(...parts.map(({ base }) => base)) - PANEL_FRONT_Z,
      highest = Math.max(...parts.map(({ base, volume }) => base + volume.depth)) + CABLE_GAP;
    const around = new THREE.Box3(
      new THREE.Vector3(0, -height, lowest),
      new THREE.Vector3(width, 0, highest),
    ).applyMatrix4(object.matrixWorld);
    solid.push({
      around,
      world: object.matrixWorld.clone(),
      inverse: object.matrixWorld.clone().invert(),
      width,
      height,
      lowest,
      highest,
      parts,
    });
  }
  const local = new THREE.Vector3(),
    grid = index(
      solid.map(({ around }) => around),
      CELL_MM,
    );
  return {
    pushOut(point) {
      // Only the panels near the point, in their order, the first that has it being the one that moves it.
      for (const near of grid.near(point)) {
        const { around, world, inverse, width, height, lowest, highest, parts } = solid[near]!;
        if (!around.containsPoint(point as THREE.Vector3)) continue;
        local.set(point.x, point.y, point.z).applyMatrix4(inverse);
        if (local.z < lowest || local.z > highest || local.x < 0 || local.x > width || local.y > 0 || local.y < -height)
          continue;
        let moved = false,
          inside = true;
        for (let pass = 0; inside && pass < PASSES; pass += 1) {
          inside = false;
          for (const part of parts) if (pushOutOfPart(local, part)) inside = moved = true;
        }
        if (moved) {
          local.applyMatrix4(world);
          point.x = local.x;
          point.y = local.y;
          point.z = local.z;
        }
        return;
      }
    },
  };
}
