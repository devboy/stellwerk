import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createShadowCasters } from './shadowCasters.ts';

test('shadows are out of date only when something that casts one came, went, moved or changed its shape', () => {
  const root = new THREE.Scene(),
    casters = createShadowCasters();
  const block = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
    knobs = new THREE.InstancedMesh(new THREE.BoxGeometry(), block.material, 2);
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(), block.material);
  block.castShadow = knobs.castShadow = true;
  root.add(block, knobs, picture);
  const collect = () => {
    root.updateMatrixWorld();
    return casters.collect(root);
  };
  assert.equal(collect(), true);
  assert.equal(collect(), false);
  picture.position.x = 5;
  assert.equal(collect(), false, 'what casts no shadow');
  block.position.x = 5;
  assert.equal(collect(), true);
  knobs.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 1, 0));
  knobs.instanceMatrix.needsUpdate = true;
  assert.equal(collect(), true);
  block.geometry.getAttribute('position').needsUpdate = true;
  assert.equal(collect(), true);
  block.visible = false;
  assert.equal(collect(), true);
  assert.equal(collect(), false);
  casters.dispose();
});
