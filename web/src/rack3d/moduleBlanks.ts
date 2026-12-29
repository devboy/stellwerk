import type * as THREE from 'three';
import { DRAW_ORDER } from './drawOrder.ts';
import { createDrawnTogether } from './drawnTogether.ts';
import { HAND_LAYER } from './hand/shadow.ts';
import type { SurfaceLibrary } from './surfaces.ts';

/**
 * The bare panels behind the print of a rack's modules, drawn with one call. A blank goes with its module: it is where
 * the module is, seen while the module is and lit like it. Its own mesh stays in the module for the shadows.
 */
export type ModuleBlanks = {
  /** Belongs anywhere in the scene of the modules; it stays at the origin of the world. */
  object: THREE.Object3D;
  add(blank: THREE.Mesh): ModuleBlank;
  dispose(): void;
};

export type ModuleBlank = {
  /** While the hand holds the module, the hand casts the blank's shadow and the room does not. */
  hold(held: boolean): void;
  remove(): void;
};

export function createModuleBlanks(surfaces: SurfaceLibrary): ModuleBlanks {
  const together = createDrawnTogether(surfaces.get('panelEdge', true), {
    renderOrder: DRAW_ORDER.blank,
    receiveShadow: true,
    room: { meshes: 128, points: 1 << 13, corners: 1 << 13 },
  });
  return {
    object: together.object,
    add(blank) {
      const remove = together.add(blank);
      return {
        hold(held) {
          blank.castShadow = !held;
          blank.layers[held ? 'enable' : 'disable'](HAND_LAYER);
        },
        remove,
      };
    },
    dispose: together.dispose,
  };
}
