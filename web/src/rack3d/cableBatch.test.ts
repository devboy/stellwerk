import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { RINGS, SIDES } from './cableBody.ts';
import { createCableFactory } from './cables.ts';

const jack = (x: number) => ({ position: new THREE.Vector3(x, 0, 0), normal: new THREE.Vector3(0, 0, 1) });

test('each cable is drawn once: with the others, or by itself while something sets it apart', () => {
  const factory = createCableFactory(),
    scene = new THREE.Group();
  scene.add(factory.together);
  const cables = [500, 1500, 2500].map(x => {
    const cable = factory.create();
    cable.route(jack(x), jack(x + 100), 0);
    scene.add(cable.object);
    return cable;
  });
  /** Which cables, by the thousands they hang at, are drawn with the others and which draw themselves. */
  const drawn = () => {
    scene.updateMatrixWorld();
    const sheaths = factory.together
      .getObjectsByProperty('isMesh', true)
      .find(mesh => !(mesh instanceof THREE.InstancedMesh)) as THREE.Mesh;
    const points = sheaths.geometry.getAttribute('position');
    return {
      together: Array.from({ length: sheaths.geometry.drawRange.count / (RINGS * SIDES * 6) }, (_, slot) =>
        Math.floor(points.getX(slot * (RINGS + 1) * (SIDES + 1)) / 1000),
      ).sort(),
      alone: cables.flatMap((cable, index) =>
        cable.object.parent && cable.object.getObjectByName('cable-span')!.layers.isEnabled(0) ? [index] : [],
      ),
    };
  };
  assert.deepEqual(drawn(), { together: [0, 1, 2], alone: [] });
  cables[1]!.fade(0.5);
  assert.deepEqual(drawn(), { together: [0, 2], alone: [1] });
  cables[0]!.object.removeFromParent();
  cables[0]!.dispose();
  assert.deepEqual(drawn(), { together: [2], alone: [1] });
  cables[1]!.fade(1);
  cables[2]!.rim('selected');
  assert.deepEqual(drawn(), { together: [1], alone: [2] });
  factory.dispose();
});
