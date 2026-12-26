import * as THREE from 'three';
import { DRAW_ORDER } from '../drawOrder.ts';
import { mergeStaticMeshes } from '../staticMerge.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';

/** Shared vocabulary for scenery: every piece is an object, a way to follow the layout and one that frees what it owns. */
export type SceneryPiece = { object: THREE.Object3D; arrange(layout: WorkspaceLayout): void; dispose(): void };

export type MeshOptions = {
  name?: string;
  position?: readonly [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
};

export function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  options: MeshOptions = {},
): THREE.Mesh {
  const item = new THREE.Mesh(geometry, material);
  if (options.name) item.name = options.name;
  if (options.position) item.position.set(...options.position);
  item.castShadow = options.castShadow ?? true;
  item.receiveShadow = options.receiveShadow ?? true;
  return item;
}

/** A point, or a way, as it lies in the plane that a face with this normal mostly faces. */
function inPlane(
  normal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  index: number,
  x: number,
  y: number,
  z: number,
): [number, number] {
  const nx = Math.abs(normal.getX(index)),
    ny = Math.abs(normal.getY(index)),
    nz = Math.abs(normal.getZ(index));
  return ny >= nx && ny >= nz ? [x, z] : nx >= nz ? [z, y] : [x, y];
}

/** Writes UVs in millimetres along each face's own plane, so a texture's repeat is simply one over its real size. */
export function millimetreUVs(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal');
  const uv = new Float32Array(position.count * 2);
  for (let index = 0; index < position.count; index += 1) {
    uv.set(inPlane(normal, index, position.getX(index), position.getY(index), position.getZ(index)), index * 2);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

/** Disposes geometries and materials found under an object. Textures stay with whoever loaded them. */
export function disposeMeshes(object: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>(),
    materials = new Set<THREE.Material>();
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    geometries.add(child.geometry);
    for (const material of [child.material].flat()) materials.add(material);
  });
  geometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
}

/** Bakes the plain meshes of something that only ever moves as one into one mesh per material. */
export function baked<Moved extends THREE.Object3D>(object: Moved): Moved {
  object.add(mergeStaticMeshes(object, DRAW_ORDER.scenery));
  return object;
}

export type Shape = {
  /** What its form depends on. As long as that stays the same it only moves. */
  form(layout: WorkspaceLayout): readonly number[];
  /** Its width and depth, if it can be pulled to another without being built anew: its halves move apart. */
  span?(layout: WorkspaceLayout): readonly [number, number];
  /** The place it moves with. */
  anchor(layout: WorkspaceLayout): readonly [number, number, number];
  /** Builds it where the layout puts it, from materials that outlive it. */
  build(layout: WorkspaceLayout): THREE.Object3D;
};

/** Moves what lies on either side of a middle that much further out; textures keep their size on it. */
function pullApart(object: THREE.Object3D, middle: readonly [number, number, number], width: number, depth: number) {
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    const position = child.geometry.getAttribute('position'),
      normal = child.geometry.getAttribute('normal'),
      uv = child.geometry.getAttribute('uv');
    for (let index = 0; index < position.count; index += 1) {
      const x = (Math.sign(position.getX(index) - middle[0]) * width) / 2,
        z = (Math.sign(position.getZ(index) - middle[2]) * depth) / 2;
      position.setXYZ(index, position.getX(index) + x, position.getY(index), position.getZ(index) + z);
      const [u, v] = inPlane(normal, index, x, 0, z);
      uv.setXY(index, uv.getX(index) + u, uv.getY(index) + v);
    }
    position.needsUpdate = uv.needsUpdate = true;
    child.geometry.computeBoundingSphere();
  });
}

export function shapedPiece(name: string, first: WorkspaceLayout, { form, span, anchor, build }: Shape): SceneryPiece {
  const object = new THREE.Group();
  object.name = name;
  let built: THREE.Object3D,
    key: string | undefined,
    from: readonly [number, number, number],
    pulled: readonly [number, number];
  const arrange = (layout: WorkspaceLayout) => {
    const next = form(layout)
        .map(value => value.toFixed(1))
        .join(),
      at = anchor(layout),
      size = span?.(layout) ?? [0, 0];
    if (next !== key) {
      if (built) {
        object.remove(built);
        built.traverse(child => {
          if (child instanceof THREE.Mesh) child.geometry.dispose();
        });
      }
      key = next;
      from = at;
      built = baked(build(layout));
      object.add(built);
      pulled = size;
    } else if (size[0] !== pulled[0] || size[1] !== pulled[1]) {
      pullApart(built, from, size[0] - pulled[0], size[1] - pulled[1]);
      pulled = size;
    }
    built.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
  };
  arrange(first);
  return { object, arrange, dispose: () => disposeMeshes(object) };
}
