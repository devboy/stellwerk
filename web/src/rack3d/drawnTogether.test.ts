import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createDrawnTogether } from './drawnTogether.ts';

/** A scene with a rack of panels, drawn together, and a camera's last look before the picture. */
function rackOf(count: number) {
  const material = new THREE.MeshBasicMaterial(),
    together = createDrawnTogether(material, {
      renderOrder: 3,
      receiveShadow: true,
      room: { meshes: 4, points: 64, corners: 64 },
    }),
    scene = new THREE.Scene(),
    rack = new THREE.Group(),
    camera = new THREE.PerspectiveCamera(),
    shapes = [new THREE.BoxGeometry(2, 2, 2), new THREE.BoxGeometry(1, 1, 1)];
  scene.add(rack, together.object);
  // Looked at from the side and above: where a mesh is drawn must not depend on where from.
  camera.position.set(400, 300, 900);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const panels = Array.from({ length: count }, (_, index) => {
    const panel = new THREE.Mesh(shapes[index % 2], material);
    panel.position.x = index * 10;
    rack.add(panel);
    return { panel, leave: together.add(panel) };
  });
  /** What the renderer is handed, as three hands it over. */
  const picture = () => {
    scene.updateMatrixWorld();
    const [drawn] = together.object.children as THREE.BatchedMesh[];
    (drawn!.onBeforeRender as (...args: unknown[]) => void)(
      { coordinateSystem: THREE.WebGLCoordinateSystem },
      scene,
      camera,
      drawn!.geometry,
      material,
    );
    return drawn!;
  };
  const drawnAt = (x: number, y = 0) =>
    new THREE.Raycaster(new THREE.Vector3(x, y, 100), new THREE.Vector3(0, 0, -1)).intersectObject(picture()).length >
    0;
  return { together, scene, rack, panels, picture, drawnAt };
}

test('however many panels there are, one mesh draws them, and the camera sees none of their own', () => {
  const { together, panels, picture } = rackOf(60),
    camera = new THREE.PerspectiveCamera();
  assert.equal(together.object.children.length, 1);
  assert.equal(picture().renderOrder, 3);
  assert.ok(panels.every(({ panel }) => panel.visible && !panel.layers.test(camera.layers)));
});

test('each is drawn where it is when the picture is taken, and only while it is shown', () => {
  const { rack, panels, drawnAt } = rackOf(12),
    [first, second] = panels;
  assert.ok(drawnAt(0) && drawnAt(10) && drawnAt(110));
  first!.panel.position.y = 50;
  assert.deepEqual([drawnAt(0), drawnAt(0, 50)], [false, true]);
  second!.panel.visible = false;
  assert.equal(drawnAt(10), false);
  second!.panel.visible = true;
  assert.equal(drawnAt(10), true);
  rack.visible = false;
  assert.equal(drawnAt(20), false);
  rack.visible = true;
  rack.removeFromParent();
  assert.equal(drawnAt(20), false);
});

test('one that leaves is drawn no more, and the others stay', () => {
  const { panels, drawnAt } = rackOf(12);
  panels[3]!.leave();
  panels[3]!.leave();
  assert.deepEqual([drawnAt(30), drawnAt(40)], [false, true]);
});
