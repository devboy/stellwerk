import * as THREE from 'three';
import { DRAWN_TOGETHER } from './drawOrder.ts';
import { createMeshBatch, type Size } from './meshBatch.ts';

/**
 * Draws meshes of one material with one call in their stead: each where it is when the picture is taken, and only while
 * it is shown. The meshes stay where they are for their shadows and whoever asks for them, unseen by the camera.
 */
export type DrawnTogether = {
  /** Belongs anywhere in the scene of the meshes; it stays at the origin of the world. */
  object: THREE.Object3D;
  /** Returns what takes the mesh out again. Its shape must stay as it is. */
  add(mesh: THREE.Mesh): () => void;
  dispose(): void;
};

export type DrawnAs = { renderOrder: number; receiveShadow: boolean; room: Size };

/** As the renderer has it: nothing on the way up to the scene may be hidden, and the way has to get there. */
function isShownIn(object: THREE.Object3D, scene: THREE.Object3D) {
  for (let at: THREE.Object3D | null = object; at; at = at.parent) {
    if (!at.visible) return false;
    if (at === scene) return true;
  }
  return false;
}

export function createDrawnTogether(
  material: THREE.Material,
  { renderOrder, receiveShadow, room }: DrawnAs,
): DrawnTogether {
  const members = new Map<THREE.Mesh, ReturnType<typeof batch.add>>();
  const follow = (scene: THREE.Object3D) => {
    for (const [mesh, member] of members) {
      const shown = isShownIn(mesh, scene);
      member.show(shown);
      if (shown) member.follow();
    }
  };
  const batch = createMeshBatch(material, {
    attributes: ['position', 'normal', 'uv'],
    room,
    made(drawn) {
      drawn.renderOrder = renderOrder;
      drawn.receiveShadow = receiveShadow;
      const prepare = drawn.onBeforeRender;
      // The last moment before it is drawn, whoever draws it: everything is where it belongs by then.
      drawn.onBeforeRender = (...args) => {
        follow(args[1]);
        prepare.apply(drawn, args);
      };
    },
  });
  batch.object.matrixWorldAutoUpdate = false;

  return {
    object: batch.object,
    add(mesh) {
      mesh.layers.set(DRAWN_TOGETHER);
      members.set(mesh, batch.add(mesh));
      return () => {
        members.get(mesh)?.remove();
        members.delete(mesh);
      };
    },
    dispose() {
      members.clear();
      batch.dispose();
    },
  };
}
