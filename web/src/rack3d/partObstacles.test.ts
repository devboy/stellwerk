import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { partSolids } from './partObstacles.ts';
import type { PickPanel } from './picker.ts';

function panelWithKnob() {
  const object = new THREE.Group();
  object.position.set(100, 50, 20);
  object.rotation.x = -0.4;
  object.updateMatrixWorld(true);
  const knob = {
    kind: 'control',
    id: 'k',
    x: 20,
    y: -30,
    base: 3,
    volume: { shape: 'round', width: 16, height: 16, depth: 14 },
  };
  return { instanceId: 'm', object, width: 40, height: 128, sites: [knob], movable: true } as unknown as PickPanel;
}
const pushed = (panel: PickPanel, x: number, y: number, z: number) => {
  const at = panel.object.localToWorld(new THREE.Vector3(x, y, z)),
    point = { x: at.x, y: at.y, z: at.z };
  partSolids([panel]).pushOut(point, 4);
  return panel.object
    .worldToLocal(new THREE.Vector3(point.x, point.y, point.z))
    .toArray()
    .map(value => Math.round(value * 10) / 10);
};

test('a cable goes over the top or past the side of a knob, whichever is nearer', () => {
  const panel = panelWithKnob();
  assert.deepEqual(pushed(panel, 20, -30, 15), [20, -30, 19.4]);
  assert.deepEqual(pushed(panel, 27, -30, 8), [30.4, -30, 8]);
  assert.deepEqual(pushed(panel, 34, -30, 8), [34, -30, 8]);
  assert.deepEqual(pushed(panel, 20, -30, 25), [20, -30, 25]);
});
