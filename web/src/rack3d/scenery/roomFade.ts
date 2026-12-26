import * as THREE from 'three';
import { KEEP_SEPARATE } from '../staticMerge.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { opacityOf, type Fading, type Surroundings } from './fadeRule.ts';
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

/** How high over the desk its things are expected to reach, at least. */
const SUBJECT_MM = 300;

export type RoomFade = {
  /** Fades what is marked under `root` for a camera at `eye` that looks at `target`. */
  see(root: THREE.Object3D, layout: WorkspaceLayout, eye: THREE.Vector3, target: THREE.Vector3): void;
  /** Makes all that can fade half see-through until the next look, so that it can be drawn that way ahead of time. */
  half(root: THREE.Object3D): void;
  /** Shows everything whole again. */
  clear(root: THREE.Object3D): void;
  dispose(): void;
};

export function createRoomFade(): RoomFade {
  /** One see-through twin of a material for each thing drawn with it, as their opacities differ. */
  const twins = new Map<THREE.Mesh, { solid: THREE.Material; faded: THREE.Material }>();
  const box = new THREE.Box3(),
    subject = new THREE.Box3();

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
    see(root, { room, desk, caseTop }, eye, target) {
      subject.min.set(desk.minX, desk.topY, desk.minZ);
      subject.max.set(desk.maxX, Math.max(caseTop, desk.topY + SUBJECT_MM), desk.maxZ);
      const surroundings: Surroundings = { room, subject };
      each(root, thing => opacityOf(thing.userData.fading, box.setFromObject(thing), eye, target, surroundings));
    },
    half: root => each(root, () => 0.5),
    clear: root => each(root, () => 1),
    dispose() {
      for (const { faded } of twins.values()) faded.dispose();
      twins.clear();
    },
  };
}
