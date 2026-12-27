import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { programsReady } from './programsReady.ts';

const nothing = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera();

function compiler(materials: THREE.Material[]) {
  const programs = new Map<THREE.Material, { isReady(): boolean }>(),
    built = new Set<THREE.Material>();
  for (const material of materials) programs.set(material, { isReady: () => built.has(material) });
  return {
    built,
    programs,
    compile: () => new Set(materials),
    properties: { get: (material: THREE.Material) => ({ currentProgram: programs.get(material) }) },
    getContext: () => ({ isContextLost: () => false }),
  };
}

test('a material disposed while its shader is waited for is not waited for any more', async () => {
  const kept = new THREE.MeshBasicMaterial(),
    disposed = new THREE.MeshBasicMaterial(),
    renderer = compiler([kept, disposed]);
  let ready = false;
  const waited = programsReady(renderer, nothing, camera).then(() => (ready = true));
  renderer.programs.delete(disposed);
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(ready, false);
  renderer.built.add(kept);
  await waited;
});

test('a driver that fails lets the view go on, and says so once', async context => {
  const said = context.mock.method(console, 'error', () => {});
  const broken = {
    ...compiler([]),
    compile: (): Set<THREE.Material> => {
      throw new Error('no context');
    },
  };
  await programsReady(broken, nothing, camera);
  await programsReady(broken, nothing, camera);
  assert.equal(said.mock.callCount(), 1);
});
