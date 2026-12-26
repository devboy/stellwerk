import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Mark an object with this when it has to stay a separate, movable mesh. */
export const KEEP_SEPARATE = 'keepSeparate';

type Bucket = {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  geometries: THREE.BufferGeometry[];
};

function plain(
  source: THREE.BufferGeometry,
  start: number,
  count: number,
  matrix: THREE.Matrix4,
): THREE.BufferGeometry {
  const flat = source.getIndex() ? source.toNonIndexed() : source;
  const geometry = new THREE.BufferGeometry();
  const take = (name: 'position' | 'normal' | 'uv', size: number) => {
    const attribute = flat.getAttribute(name);
    const values = new Float32Array(count * size);
    if (attribute)
      for (let index = 0; index < count; index += 1) {
        for (let axis = 0; axis < size; axis += 1)
          values[index * size + axis] = attribute.getComponent(start + index, axis);
      }
    geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
  };
  take('position', 3);
  take('normal', 3);
  take('uv', 2);
  if (flat !== source) flat.dispose();
  return geometry.applyMatrix4(matrix);
}

/**
 * Bakes the plain meshes under an object into one mesh per material and shadow setting, removing the originals.
 * Lights, groups and anything marked to stay separate are left where they are.
 */
export function mergeStaticMeshes(root: THREE.Object3D, renderOrder: number): THREE.Group {
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert();
  const buckets = new Map<string, Bucket>();
  const sources: THREE.Mesh[] = [];
  root.traverse(child => {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh || child.userData[KEEP_SEPARATE]) return;
    sources.push(child);
    const materials = [child.material].flat() as THREE.Material[];
    const geometry = child.geometry as THREE.BufferGeometry;
    const total = geometry.getIndex()?.count ?? geometry.getAttribute('position').count;
    const ranges = materials.length > 1 ? geometry.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const matrix = toRoot.clone().multiply(child.matrixWorld);
    for (const range of ranges) {
      const material = materials[range.materialIndex ?? 0]!;
      if (!material.visible) continue;
      const key = `${material.uuid}:${child.castShadow}:${child.receiveShadow}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { material, castShadow: child.castShadow, receiveShadow: child.receiveShadow, geometries: [] };
        buckets.set(key, bucket);
      }
      bucket.geometries.push(plain(geometry, range.start, range.count, matrix));
    }
  });
  const merged = new THREE.Group();
  merged.name = `${root.name}:merged`;
  for (const { material, castShadow, receiveShadow, geometries } of buckets.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.renderOrder = renderOrder;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    geometries.forEach(geometry => geometry.dispose());
    merged.add(mesh);
  }
  new Set(sources.map(source => source.geometry as THREE.BufferGeometry)).forEach(geometry => geometry.dispose());
  sources.forEach(source => source.removeFromParent());
  return merged;
}
