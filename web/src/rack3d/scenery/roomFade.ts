import * as THREE from 'three';
import { KEEP_SEPARATE } from '../staticMerge.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { covers, placedOpacity, type Fading } from './fadeRule.ts';
import { baked } from './sceneryParts.ts';

/** Marks an object to fade as one thing of the room. */
export function fades(object: THREE.Object3D, fading: Fading) {
  object.userData.fading = fading;
}

/** A thing of the room that fades, baked on its own, so that it stays apart from what it is built among. */
export function fading<Thing extends THREE.Object3D>(thing: Thing, how: Fading): Thing {
  fades(baked(thing), how);
  thing.traverse(child => {
    if (child instanceof THREE.Mesh) child.userData[KEEP_SEPARATE] = true;
  });
  return thing;
}

/** How long a thing takes to go or to come back, and how much room around a rack or device is to stay in sight. */
const EASE_MS = 180,
  MARGIN = 20;

export type RoomFade = {
  /**
   * Fades what is marked under `root` for this camera. `now` is the time, or null for no easing. Returns whether
   * anything is still on its way.
   */
  see(root: THREE.Object3D, layout: WorkspaceLayout, camera: THREE.Camera, now: number | null): boolean;
  /** Makes all that can fade half see-through until the next look, so that it can be drawn that way ahead of time. */
  half(root: THREE.Object3D): void;
  /** Shows everything whole again. */
  clear(root: THREE.Object3D): void;
  dispose(): void;
};

/** How far a thing is gone for covering something, and where that is heading. */
type Cover = { gone: boolean; part: number; at: number };

export function createRoomFade(): RoomFade {
  /** One see-through twin of a material for each thing drawn with it, as their opacities differ. */
  const twins = new Map<THREE.Mesh, { solid: THREE.Material; faded: THREE.Material }>();
  const covered = new WeakMap<THREE.Object3D, Cover>();
  const box = new THREE.Box3(),
    content: THREE.Box3[] = [];

  const faded = (solid: THREE.Material & { defines?: object }) => {
    const twin = solid.clone() as typeof solid;
    // Cloning leaves these behind.
    twin.onBeforeCompile = solid.onBeforeCompile;
    twin.customProgramCacheKey = solid.customProgramCacheKey;
    if (solid.defines) twin.defines = { ...solid.defines };
    twin.transparent = true;
    twin.depthWrite = false;
    return twin;
  };

  const paint = (mesh: THREE.Mesh, opacity: number) => {
    let twin = twins.get(mesh);
    if (opacity >= 1) {
      if (twin) mesh.material = twin.solid;
      return;
    }
    if (!twin) {
      const solid = mesh.material as THREE.Material;
      twin = { solid, faded: faded(solid) };
      twins.set(mesh, twin);
    }
    twin.faded.opacity = opacity * twin.solid.opacity;
    twin.faded.visible = opacity > 0;
    mesh.material = twin.faded;
  };

  const each = (root: THREE.Object3D, opacity: (thing: THREE.Object3D) => number) =>
    root.traverse(thing => {
      if (!thing.userData.fading) return;
      const value = opacity(thing);
      thing.userData.opacity = value;
      thing.traverse(child => {
        if (child instanceof THREE.Mesh) paint(child, value);
      });
    });

  return {
    see(root, { room, content: standing }, camera, now) {
      content.length = 0;
      for (const { min, max } of standing)
        content.push(new THREE.Box3().copy({ min, max } as THREE.Box3).expandByScalar(MARGIN));
      let moving = false;
      each(root, thing => {
        const how = thing.userData.fading as Fading,
          opacity = placedOpacity(how, camera.position, room);
        if (!how.sight) return opacity;
        const before = covered.get(thing),
          gone = covers(camera.matrixWorldInverse, box.setFromObject(thing), content, before?.gone ?? false),
          aim = gone ? 1 : 0;
        // The first look finds everything as it is to be.
        let part = aim;
        if (before && now !== null) {
          // After a rest, the time that passed is no part of the way.
          const step = Math.min(now - before.at, 50) / EASE_MS;
          part = THREE.MathUtils.clamp(aim, before.part - step, before.part + step);
        }
        covered.set(thing, { gone, part, at: now ?? 0 });
        moving ||= part !== aim;
        return Math.min(opacity, 1 - part);
      });
      return moving;
    },
    half: root => each(root, () => 0.5),
    clear: root => each(root, () => 1),
    dispose() {
      for (const { faded } of twins.values()) faded.dispose();
      twins.clear();
    },
  };
}
