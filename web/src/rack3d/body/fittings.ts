import * as THREE from 'three';
import { DRAW_ORDER } from '../drawOrder.ts';
import type { CaseKit } from './kit.ts';

const UNTURNED = new THREE.Quaternion();

/** Small fixed parts put on a case, each shape made once for every size. The rack bakes them into one mesh per material. */
export type Fittings = {
  /** One more of a part. Small ones throw no shadow anyone would see. */
  put(
    name: string,
    create: () => THREE.BufferGeometry,
    material: THREE.Material,
    at: THREE.Vector3,
    turn?: THREE.Quaternion,
    casts?: boolean,
  ): void;
  meshes(): THREE.Mesh[];
};

export function createFittings(kit: CaseKit): Fittings {
  const meshes: THREE.Mesh[] = [];
  return {
    put(name, create, material, at, turn = UNTURNED, casts = true) {
      const mesh = new THREE.Mesh(kit.geometry(name, create), material);
      mesh.name = `case-${name}`;
      mesh.userData = { kind: 'cabinet-structure', casts };
      mesh.position.copy(at);
      mesh.quaternion.copy(turn);
      mesh.renderOrder = DRAW_ORDER.case;
      meshes.push(mesh);
    },
    meshes: () => meshes,
  };
}
