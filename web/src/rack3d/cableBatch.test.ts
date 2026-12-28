import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { RINGS, SIDES } from './cableBody.ts';
import { createCableFactory } from './cables.ts';
import { DRAW_ORDER } from './drawOrder.ts';

const jack = (x: number) => ({ position: new THREE.Vector3(x, 0, 0), normal: new THREE.Vector3(0, 0, 1) });

test('each cable is drawn once: with the solid or the see-through ones, or by itself while outlined', () => {
  const factory = createCableFactory(),
    set = factory.createSet(),
    scene = new THREE.Group();
  scene.add(set.together);
  const cables = [500, 1500, 2500].map(x => {
    const cable = set.create();
    cable.route(jack(x), jack(x + 100), 0);
    scene.add(cable.object);
    return cable;
  });
  /** Which cables, by the thousands they hang at, are drawn in which way. */
  const drawn = () => {
    scene.updateMatrixWorld();
    const ways = { solid: [] as number[], through: [] as number[] };
    for (const object of set.together.getObjectsByProperty('isMesh', true)) {
      const mesh = object as THREE.Mesh;
      if (mesh instanceof THREE.InstancedMesh || (mesh.material as THREE.Material).colorWrite === false) continue;
      const points = mesh.geometry.getAttribute('position'),
        into = mesh.renderOrder === DRAW_ORDER.seeThrough ? ways.through : ways.solid;
      for (let slot = 0; slot < mesh.geometry.drawRange.count / (RINGS * SIDES * 6); slot += 1)
        into.push(Math.floor(points.getX(slot * (RINGS + 1) * (SIDES + 1)) / 1000));
    }
    return {
      solid: ways.solid.sort(),
      through: ways.through.sort(),
      alone: cables.flatMap((cable, index) =>
        cable.object.parent && cable.object.getObjectByName('cable-span')!.layers.isEnabled(0) ? [index] : [],
      ),
    };
  };
  assert.deepEqual(drawn(), { solid: [0, 1, 2], through: [], alone: [] });
  cables[1]!.emphasis(0);
  assert.deepEqual(drawn(), { solid: [0, 2], through: [1], alone: [] });
  cables[0]!.object.removeFromParent();
  cables[0]!.dispose();
  assert.deepEqual(drawn(), { solid: [2], through: [1], alone: [] });
  cables[1]!.emphasis(1);
  cables[2]!.rim('selected');
  assert.deepEqual(drawn(), { solid: [1], through: [], alone: [2] });
  factory.dispose();
});

/** The draw calls a camera makes of what is under an object: the meshes it sees that have something to draw. */
function calls(object: THREE.Object3D): number {
  const camera = new THREE.Layers();
  let drawn = 0;
  object.updateMatrixWorld();
  object.traverseVisible(child => {
    if (!(child instanceof THREE.Mesh) || !child.layers.test(camera)) return;
    if (child instanceof THREE.InstancedMesh ? child.count : child.geometry.drawRange.count) drawn += 1;
  });
  return drawn;
}

test('cables that step back together cost no more draw calls the more of them there are', () => {
  const faded = (count: number) => {
    const factory = createCableFactory(),
      set = factory.createSet(),
      scene = new THREE.Group();
    scene.add(set.together);
    for (let index = 0; index < count; index += 1) {
      const cable = set.create();
      cable.route(jack(index * 500), jack(index * 500 + 100), 0);
      cable.emphasis(0);
      scene.add(cable.object);
    }
    const drawn = calls(scene);
    factory.dispose();
    return drawn;
  };
  // Depth and colour, once each for the sheaths, the two parts of the plugs and the shadows under them.
  assert.equal(faded(12), faded(3));
  assert.equal(faded(3), 7);
});
