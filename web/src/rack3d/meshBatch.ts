import * as THREE from 'three';

/** Meshes that look the same apart from their shape, drawn with one call. They may move and change shape; only their outlines are drawn. */
export type MeshBatch = {
  object: THREE.Object3D;
  add(source: THREE.Mesh): MeshInBatch;
  dispose(): void;
};
export type MeshInBatch = {
  /** Takes over where the mesh is now, and its shape if that has changed. Returns whether either had. */
  follow(): boolean;
  remove(): void;
};

type Size = { meshes: number; points: number; corners: number };
const START: Record<'fixed' | 'bends', Size> = {
  fixed: { meshes: 256, points: 1 << 17, corners: 1 << 19 },
  bends: { meshes: 32, points: 1 << 15, corners: 1 << 18 },
};
const GROWTH = 1.5;

type Shape = { id: number; users: number; version: number };
type Member = { source: THREE.Mesh; id: number; matrix: Float32Array };

const pointsOf = (geometry: THREE.BufferGeometry) => geometry.getAttribute('position');
const cornersOf = (geometry: THREE.BufferGeometry) => geometry.index?.count ?? pointsOf(geometry).count;
export const versionOf = (points: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
  points instanceof THREE.InterleavedBufferAttribute ? points.data.version : points.version;

/** Only where the points are and how they are joined, in the one layout that all members of a batch must share. */
function outlineOf(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const points = pointsOf(geometry),
    outline = new THREE.BufferGeometry(),
    positions = new Float32Array(points.count * 3);
  for (let index = 0; index < points.count; index += 1) {
    positions[index * 3] = points.getX(index);
    positions[index * 3 + 1] = points.getY(index);
    positions[index * 3 + 2] = points.getZ(index);
  }
  outline.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  outline.setIndex(
    geometry.index ??
      new THREE.BufferAttribute(
        Uint32Array.from({ length: points.count }, (_, index) => index),
        1,
      ),
  );
  return outline;
}

/** `bends` is for meshes that keep changing their shape. */
export function createMeshBatch(material: THREE.Material, bends = false): MeshBatch {
  const start = START[bends ? 'bends' : 'fixed'];
  const object = new THREE.Group(),
    members = new Set<Member>();
  let shapes = new Map<THREE.BufferGeometry, Shape>(),
    used: Size = { meshes: 0, points: 0, corners: 0 },
    room = start,
    batch = create(room);
  /** Room that shapes which have gone still take up, until the batch is closed up. */
  let gone = { points: 0, corners: 0 };

  function create({ meshes, points, corners }: Size): THREE.BatchedMesh {
    const mesh = new THREE.BatchedMesh(meshes, points, corners, material);
    // Everything is in every shadow map, and depth needs no order; so three.js has nothing to work out per mesh.
    mesh.perObjectFrustumCulled = mesh.sortObjects = mesh.frustumCulled = false;
    // three.js r180 looks for a batch's colours under a name it doesn't use, and works out the shader anew for every draw.
    Object.assign(mesh, { colorTexture: null });
    object.add(mesh);
    return mesh;
  }
  /** Starts again with what is there now, with more room. */
  const rebuild = (coming: THREE.BufferGeometry) => {
    const geometries = new Set([...members].map(({ source }) => source.geometry)).add(coming);
    const wanted = [...geometries].reduce(
      (sum, geometry) => ({
        ...sum,
        points: sum.points + pointsOf(geometry).count,
        corners: sum.corners + cornersOf(geometry),
      }),
      { meshes: members.size + 1, points: 0, corners: 0 },
    );
    const enough = (part: keyof Size) => Math.max(start[part], Math.ceil(wanted[part] * GROWTH));
    object.clear();
    batch.dispose();
    room = { meshes: enough('meshes'), points: enough('points'), corners: enough('corners') };
    batch = create(room);
    shapes = new Map();
    used = { meshes: 0, points: 0, corners: 0 };
    gone = { points: 0, corners: 0 };
    for (const member of members) {
      enter(member);
      follow(member);
    }
  };
  const fits = (geometry: THREE.BufferGeometry) =>
    used.meshes < room.meshes &&
    (shapes.has(geometry) ||
      (used.points + pointsOf(geometry).count <= room.points && used.corners + cornersOf(geometry) <= room.corners));
  /** Moves the shapes together over those that have gone, which costs far less than starting again. */
  const closeUp = () => {
    // With no shape left, three.js would not move its end of the buffer back; only starting again does.
    if (!gone.points || !shapes.size) return;
    batch.optimize();
    used.points -= gone.points;
    used.corners -= gone.corners;
    gone = { points: 0, corners: 0 };
  };
  /** Gives a mesh its place in the batch, where there is room. */
  const enter = (member: Member) => {
    const { geometry } = member.source;
    let shape = shapes.get(geometry);
    if (!shape) {
      shape = { id: batch.addGeometry(outlineOf(geometry)), users: 0, version: versionOf(pointsOf(geometry)) };
      shapes.set(geometry, shape);
      used.points += pointsOf(geometry).count;
      used.corners += cornersOf(geometry);
    }
    shape.users += 1;
    if (bends) (pointsOf(batch.geometry) as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    used.meshes += 1;
    member.id = batch.addInstance(shape.id);
    member.matrix.fill(NaN);
  };
  const follow = ({ source, id, matrix }: Member) => {
    const { elements } = source.matrixWorld,
      moved = elements.some((value, index) => Math.fround(value) !== matrix[index]);
    if (moved) {
      matrix.set(elements);
      batch.setMatrixAt(id, source.matrixWorld);
    }
    const points = pointsOf(source.geometry),
      shape = shapes.get(source.geometry)!,
      version = versionOf(points);
    if (shape.version === version) return moved;
    shape.version = version;
    const { vertexStart } = batch.getGeometryRangeAt(shape.id)!,
      all = pointsOf(batch.geometry) as THREE.BufferAttribute;
    if (points instanceof THREE.BufferAttribute && points.array instanceof Float32Array)
      (all.array as Float32Array).set(points.array, vertexStart * 3);
    else
      for (let index = 0; index < points.count; index += 1)
        all.setXYZ(vertexStart + index, points.getX(index), points.getY(index), points.getZ(index));
    all.addUpdateRange(vertexStart * 3, points.count * 3);
    all.needsUpdate = true;
    return true;
  };

  return {
    object,
    add(source) {
      const { geometry } = source,
        member: Member = { source, id: -1, matrix: new Float32Array(16) };
      if (!fits(geometry)) closeUp();
      if (!fits(geometry)) rebuild(geometry);
      enter(member);
      members.add(member);
      return {
        follow: () => follow(member),
        remove() {
          members.delete(member);
          batch.deleteInstance(member.id);
          used.meshes -= 1;
          const shape = shapes.get(geometry)!;
          shape.users -= 1;
          if (shape.users) return;
          const { vertexCount, indexCount } = batch.getGeometryRangeAt(shape.id)! as {
            vertexCount: number;
            indexCount: number;
          };
          gone.points += vertexCount;
          gone.corners += indexCount;
          batch.deleteGeometry(shape.id);
          shapes.delete(geometry);
        },
      };
    },
    dispose() {
      batch.dispose();
      object.clear();
    },
  };
}
