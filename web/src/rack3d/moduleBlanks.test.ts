import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HAND_LAYER } from './hand/shadow.ts';
import { createModuleBlanks } from './moduleBlanks.ts';
import type { SurfaceLibrary } from './surfaces.ts';

test('a held blank casts its shadow with the hand instead of the room, and stays unseen by the camera', () => {
  const surfaces = { get: () => new THREE.MeshStandardMaterial() } as unknown as SurfaceLibrary,
    blank = new THREE.Mesh(new THREE.BoxGeometry()),
    inHand = new THREE.Layers(),
    camera = new THREE.PerspectiveCamera();
  inHand.set(HAND_LAYER);
  blank.castShadow = true;
  const kept = createModuleBlanks(surfaces).add(blank);
  const state = () => [blank.castShadow, blank.layers.test(inHand), blank.layers.test(camera.layers)];
  kept.hold(true);
  assert.deepEqual(state(), [false, true, false]);
  kept.hold(false);
  assert.deepEqual(state(), [true, false, false]);
});
