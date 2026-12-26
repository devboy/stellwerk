import type { Solid } from './cableExits.ts';
import * as THREE from 'three';
import { turnedBy } from '../hardware/controlFootprint.ts';
import { PANEL_FRONT_Z, type SiteVolume } from './hardwareParts.ts';
import type { Obstacle } from './obstacles.ts';
import type { PickPanel } from './picker.ts';

/** Parts lower than this are covered by the distance cables keep from panels anyway. */
const STANDS_OUT_MM = 5;
/** From the middle of a cable to what it lies against. */
const CABLE_GAP = 2.4;
/** Beside one part there may be the next, such as the ring around a double knob. */
const PASSES = 4;

type Part = { x: number; y: number; base: number; volume: SiteVolume };
/** `around` is the box in the world that nothing outside of can be in a part, which most points are. */
type Panel = {
  around: THREE.Box3;
  world: THREE.Matrix4;
  inverse: THREE.Matrix4;
  width: number;
  height: number;
  lowest: number;
  highest: number;
  parts: readonly Part[];
};

/** Moves a point in panel space out of a part, over its top or past its side, whichever is nearer. */
function pushOutOfPart(point: THREE.Vector3, { x, y, base, volume }: Part): boolean {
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

/** The knobs, faders and switches that stand out of the panels, where they are now. World matrices must be current. */
export function partSolids(panels: Iterable<PickPanel>): Obstacle {
  const solid: Panel[] = [];
  for (const { object, width, height, sites } of panels) {
    const parts = sites.flatMap(({ kind, x, y, base, volume }) =>
      kind === 'control' && volume && volume.depth > STANDS_OUT_MM ? [{ x, y, base, volume }] : [],
    );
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
  const local = new THREE.Vector3();
  return {
    pushOut(point) {
      for (const {
        around: { min, max },
        world,
        inverse,
        width,
        height,
        lowest,
        highest,
        parts,
      } of solid) {
        if (
          point.x < min.x ||
          point.x > max.x ||
          point.y < min.y ||
          point.y > max.y ||
          point.z < min.z ||
          point.z > max.z
        )
          continue;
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
