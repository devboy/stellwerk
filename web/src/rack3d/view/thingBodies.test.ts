import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { DeskThings } from './deskThings.ts';
import { createThingBodies } from './thingBodies.ts';

test('a thing of the studio is met on what is seen of it, not on the room it takes', () => {
  // Two leaves with a gap between them.
  const shape = new THREE.Group();
  for (const x of [-60, 60]) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(40, 40));
    leaf.position.set(x, 100, 0);
    shape.add(leaf);
  }
  shape.updateMatrixWorld(true);
  const things = { standing: () => [], hand: () => null } as unknown as DeskThings,
    box = new THREE.Box3(new THREE.Vector3(-90, 0, -90), new THREE.Vector3(90, 260, 90)),
    bodies = createThingBodies(things, () => [{ thing: 'studio:plant', box, shape }]),
    towards = (x: number) => new THREE.Ray(new THREE.Vector3(x, 100, 500), new THREE.Vector3(0, 0, -1)),
    none = () => 0;
  assert.equal(bodies.hit(towards(60), none)?.distance, 500);
  assert.equal(bodies.hit(towards(0), none), null);
});
