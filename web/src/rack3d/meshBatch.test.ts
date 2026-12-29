import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createMeshBatch } from './meshBatch.ts';

const hits = (object: THREE.Object3D, x: number, y = 0) =>
  new THREE.Raycaster(new THREE.Vector3(x, y, 100), new THREE.Vector3(0, 0, -1)).intersectObject(object, true).length >
  0;
const place = (geometry: THREE.BufferGeometry, x: number) => {
  const mesh = new THREE.Mesh(geometry);
  mesh.position.x = x;
  mesh.updateMatrixWorld();
  return mesh;
};

test('every mesh is drawn where it is, however many come and go', () => {
  const batch = createMeshBatch(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
    shared = new THREE.BoxGeometry(1, 1, 1);
  const joined = Array.from({ length: 700 }, (_, index) => {
    const mesh = place(
        index % 3
          ? shared
          : index % 2
            ? new THREE.SphereGeometry(0.6, 60, 60)
            : new THREE.PlaneGeometry(1, 1).toNonIndexed(),
        index * 4,
      ),
      own = batch.add(mesh);
    own.follow();
    return { mesh, own };
  });
  joined.forEach(({ own }, index) => {
    if (index % 5 === 0) own.remove();
  });
  joined.forEach(({ mesh, own }, index) => {
    if (index % 5 === 1) {
      mesh.position.y = 50;
      mesh.updateMatrixWorld();
      own.follow();
    }
  });
  for (let index = 0; index < joined.length; index += 1) {
    assert.equal(hits(batch.object, index * 4), index % 5 > 1, `mesh ${index} at its first place`);
    assert.equal(hits(batch.object, index * 4, 50), index % 5 === 1, `mesh ${index} at its second place`);
  }
});

test('a mesh that changes its shape is drawn in the new one', () => {
  const batch = createMeshBatch(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
    mesh = place(new THREE.PlaneGeometry(1, 1), 0),
    own = batch.add(mesh),
    points = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  own.follow();
  for (let index = 0; index < points.count; index += 1) points.setX(index, points.getX(index) + 20);
  points.needsUpdate = true;
  own.follow();
  const drawn = batch.object.children[0] as THREE.BatchedMesh,
    xs = Array.from({ length: 4 }, (_, index) => drawn.geometry.getAttribute('position').getX(index));
  assert.ok(xs.every(x => x > 19));
});

test('meshes that all leave and come back, over and over, always find room', () => {
  const batch = createMeshBatch(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), { bends: true });
  const meshes = [0, 4, 8].map(x => place(new THREE.SphereGeometry(0.6, 100, 100), x));
  for (let round = 0; round < 8; round += 1) {
    const joined = meshes.map(mesh => batch.add(mesh));
    joined.forEach(own => own.follow());
    for (const {
      position: { x },
    } of meshes)
      assert.ok(hits(batch.object, x), `mesh at ${x} in round ${round}`);
    joined.forEach(own => own.remove());
  }
});
