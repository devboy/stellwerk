import * as THREE from 'three';
import { createMeshBatch, versionOf, type MeshBatch } from './meshBatch.ts';

/** What throws shadows, as few draw calls as it takes: every shadow map draws all of it. */
export type ShadowCasters = {
  scene: THREE.Scene;
  /** Follows everything visible that casts a shadow, wherever it is now. World matrices must be current. Returns whether any shadow is another now. */
  collect(root: THREE.Object3D): boolean;
  /** How many meshes cast a shadow. */
  count(): number;
  dispose(): void;
};

type Source = THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;
type Caster = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  seen: number;
  follow(): boolean;
  remove(): void;
};

/** Which meshes throw this shadow, and which of their sides are drawn into it. */
export type Casting = { casts(mesh: THREE.Mesh): boolean; side(side: THREE.Side): THREE.Side };

/** Drawing the far sides of solid things keeps their lit sides free of self-shadowing. */
const CAST_SIDE: Record<THREE.Side, THREE.Side> = {
  [THREE.FrontSide]: THREE.BackSide,
  [THREE.BackSide]: THREE.FrontSide,
  [THREE.DoubleSide]: THREE.DoubleSide,
};

const cutoutOf = (material: THREE.Material & { map?: THREE.Texture | null }) =>
  material.alphaTest > 0 && material.map ? { map: material.map, alphaTest: material.alphaTest } : null;

const ROOM: Casting = { casts: mesh => mesh.castShadow, side: side => CAST_SIDE[side] };

export function createShadowCasters({ casts, side }: Casting = ROOM): ShadowCasters {
  const scene = new THREE.Scene(),
    casters = new Map<Source, Caster>(),
    materials = new Map<string, THREE.MeshBasicMaterial>(),
    batches = new Map<string, MeshBatch>();
  scene.matrixWorldAutoUpdate = false;
  let round = 0;

  /** Each way of drawing has materials of its own: three.js works out the shader again whenever one material goes from one to another. */
  const materialFor = (source: THREE.Material, drawn: 'joined' | 'instanced' | 'alone'): THREE.MeshBasicMaterial => {
    const cutout = cutoutOf(source),
      key = `${drawn}:${source.side}:${cutout ? source.uuid : ''}`;
    let material = materials.get(key);
    if (!material) {
      material = new THREE.MeshBasicMaterial({
        side: side(source.side),
        colorWrite: false,
        map: cutout?.map ?? null,
        alphaTest: cutout?.alphaTest ?? 0,
        toneMapped: false,
      });
      materials.set(key, material);
    }
    return material;
  };
  /** What changes its shape all the time, such as cables, has a small batch to itself, as the graphics card may copy all of one that changes. */
  const batchFor = (material: THREE.Material, geometry: THREE.BufferGeometry) => {
    const points = geometry.getAttribute('position'),
      bends = points instanceof THREE.BufferAttribute && points.usage === THREE.DynamicDrawUsage,
      key = `${material.side}:${bends}`;
    let batch = batches.get(key);
    if (!batch) {
      batch = createMeshBatch(materialFor(material, 'joined'), { bends });
      batches.set(key, batch);
      scene.add(batch.object);
    }
    return batch;
  };
  /** Those that share a shape already, are cut out by a picture or mirrored keep a draw call of their own. */
  const alone = (source: Source): Pick<Caster, 'follow' | 'remove'> => {
    const instanced = source instanceof THREE.InstancedMesh ? source : null,
      own = (from: THREE.Material) => materialFor(from, instanced ? 'instanced' : 'alone');
    const material = Array.isArray(source.material) ? source.material.map(own) : own(source.material),
      mesh = instanced
        ? new THREE.InstancedMesh(source.geometry, material, 0)
        : new THREE.Mesh(source.geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorld = source.matrixWorld;
    scene.add(mesh);
    const drawnAt = new THREE.Matrix4();
    let drawn = -1,
      count = -1;
    /** Rises with every change of what is drawn: its points, its instances and the picture it is cut out by. */
    const version = () =>
      versionOf(source.geometry.getAttribute('position')) +
      (instanced?.instanceMatrix.version ?? 0) +
      [source.material].flat().reduce((sum, from) => sum + (cutoutOf(from)?.map.version ?? 0), 0);
    return {
      follow() {
        mesh.frustumCulled = source.frustumCulled;
        if (instanced) Object.assign(mesh, { instanceMatrix: instanced.instanceMatrix, count: instanced.count });
        const now = version(),
          moved = now !== drawn || (instanced?.count ?? 0) !== count || !drawnAt.equals(source.matrixWorld);
        if (moved) {
          drawn = now;
          count = instanced?.count ?? 0;
          drawnAt.copy(source.matrixWorld);
        }
        return moved;
      },
      remove: () => {
        scene.remove(mesh);
      },
    };
  };
  const add = (source: Source): Caster => {
    const { geometry, material } = source;
    const joins =
      !(source instanceof THREE.InstancedMesh) &&
      !Array.isArray(material) &&
      !cutoutOf(material) &&
      geometry.drawRange.count === Infinity &&
      source.matrixWorld.determinant() > 0;
    const caster = {
      geometry,
      material,
      seen: round,
      ...(joins ? batchFor(material, geometry).add(source) : alone(source)),
    };
    casters.set(source, caster);
    return caster;
  };

  return {
    scene,
    collect(root) {
      round += 1;
      let changed = false;
      root.traverseVisible(child => {
        if (!(child instanceof THREE.Mesh) || !casts(child)) return;
        const source = child as Source;
        let caster = casters.get(source);
        if (caster && (caster.geometry !== source.geometry || caster.material !== source.material)) {
          caster.remove();
          caster = undefined;
        }
        caster ??= add(source);
        caster.seen = round;
        // Every one has to follow, whether or not another has changed already.
        changed = caster.follow() || changed;
      });
      for (const [source, caster] of casters)
        if (caster.seen !== round) {
          caster.remove();
          casters.delete(source);
          changed = true;
        }
      return changed;
    },
    count: () => casters.size,
    dispose() {
      scene.clear();
      casters.clear();
      batches.forEach(batch => batch.dispose());
      materials.forEach(material => material.dispose());
    },
  };
}
