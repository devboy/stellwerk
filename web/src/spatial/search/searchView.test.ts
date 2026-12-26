import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Definition, Instance, Project } from '../../generated/contracts.ts';
import { REACH } from '../../design/carousel.ts';
import { createShapeLibrary } from '../../rack3d/hardwareShapes.ts';
import { createModuleGeometryLibrary, type ModuleKit } from '../../rack3d/moduleObject.ts';
import { createSurfaceLibrary } from '../../rack3d/surfaces.ts';
import type { FollowingCables } from '../followingCables.ts';
import { createSearchView, type SearchView } from './searchView.ts';
import { createStandIns } from './standIns.ts';

const LIBRARY = 151;
const definitions = Array.from({ length: LIBRARY }, (_, index) => ({
  id: `d${index}`,
  manufacturer: '',
  model: `Module ${index}`,
  variant: '',
  hp: [4, 8, 14, 56][index % 4],
  panelHeightMm: 128.5,
  sources: [],
  ports: [{ id: 'in', label: 'in', direction: 'in', xMm: 10, yMm: 110 }],
  controls: [{ id: 'k', label: 'k', kind: 'knob', xMm: 10, yMm: 30 }],
})) as unknown as Definition[];
const project = {
  definitions,
  instances: [],
  case: { banks: [], rows: [], placements: [] },
  patch: { connections: [] },
} as unknown as Project;
const results = (from: number, to: number): Instance[] =>
  definitions
    .slice(from, to)
    .map(({ id }) => ({ id: `found:${id}`, definitionId: id, status: 'off-rack', values: {} }));

function createView() {
  const kit: ModuleKit = {
    geometry: createModuleGeometryLibrary(),
    surfaces: createSurfaceLibrary(),
    faceplates: {
      isReadable: () => true,
      awaits: () => false,
      material: () => null,
      colors: () => null,
      outline: () => null,
      release() {},
    } as unknown as ModuleKit['faceplates'],
    markings: { material: () => null } as unknown as ModuleKit['markings'],
  };
  const cables = { read() {}, rest() {}, draw() {}, all: () => [] } as unknown as FollowingCables;
  return createSearchView({ standIns: createStandIns(kit, createShapeLibrary()), cables, readRack() {} });
}
const show = (stage: SearchView, instances: Instance[], chosen = 0) =>
  stage.show({
    project,
    instances,
    chosen,
    drawn: ({ definitionId }) => definitions.find(({ id }) => id === definitionId),
    faceplateOpacity: 0,
    aspect: 2,
    words: 0.3,
    desk: { topY: -200, caseFrontZ: 0, centerX: 0 },
  });
const run = (stage: SearchView, frames: number, animated = true) => {
  for (let frame = 0; frame < frames; frame += 1) stage.step(1 / 60, animated);
};

/** How much is actually drawn: the panels that are visible, and every piece of hardware among them. */
function drawn(stage: SearchView) {
  stage.object.updateMatrixWorld(true);
  const panels: THREE.Object3D[] = [];
  let parts = 0,
    floating = 0;
  for (const child of stage.object.children) if (child.name !== 'hardware-batches' && child.visible) panels.push(child);
  const homes = panels.map(panel => panel.matrixWorld.clone().invert()),
    at = new THREE.Vector3(),
    matrix = new THREE.Matrix4();
  stage.object.traverse(mesh => {
    if (!(mesh instanceof THREE.InstancedMesh)) return;
    for (let index = 0; index < mesh.count; index += 1) {
      mesh.getMatrixAt(index, matrix);
      parts += 1;
      if (
        !homes.some(home => {
          at.setFromMatrixPosition(matrix).applyMatrix4(home);
          return at.x > -1 && at.x < 290 && at.y < 1 && at.y > -130 && Math.abs(at.z) < 40;
        })
      )
        floating += 1;
    }
  });
  return { panels: panels.length, parts, floating };
}
function assertNothing(stage: SearchView, when: string) {
  assert.equal(stage.active(), false, `${when}: still busy`);
  assert.deepEqual(drawn(stage), { panels: 0, parts: 0, floating: 0 }, when);
}
function assertRow(stage: SearchView, when: string) {
  const { panels, parts, floating } = drawn(stage);
  assert.ok(panels > 0 && panels <= 2 * REACH + 1, `${when}: ${panels} panels`);
  assert.ok(parts > 0 && floating === 0, `${when}: ${floating} of ${parts} parts float`);
}

test('only the modules around the chosen one of a large library are drawn, and none once the search is gone', () => {
  const stage = createView(),
    all = results(0, LIBRARY);
  show(stage, all);
  run(stage, 60);
  assertRow(stage, 'open');
  for (let chosen = 0; chosen < LIBRARY; chosen += 3) {
    show(stage, all, chosen);
    run(stage, 2);
  }
  run(stage, 90);
  assertRow(stage, 'browsed to the end');
  show(stage, results(20, 23));
  run(stage, 60);
  assert.equal(drawn(stage).panels, 3);
  stage.show(null);
  run(stage, 30);
  assertNothing(stage, 'closed');
  stage.show(null);
  assert.equal(stage.step(1 / 60, true), false, 'and rests');
});

test('however a search is interrupted, it ends with nothing drawn', () => {
  const stage = createView();
  show(stage, results(0, 80));
  run(stage, 3);
  stage.show(null);
  run(stage, 2);
  show(stage, results(40, 90), 7);
  run(stage, 4);
  show(stage, []);
  run(stage, 1);
  show(stage, results(5, 9));
  run(stage, 2);
  stage.show(null);
  run(stage, 40);
  assertNothing(stage, 'interrupted');
  show(stage, []);
  run(stage, 30);
  stage.show(null);
  run(stage, 30);
  assertNothing(stage, 'closed on no match');
});

test('a taken module goes to the hand while the others fade, and then it is gone too', () => {
  const stage = createView(),
    hand = new THREE.Object3D();
  hand.position.set(-500, 300, 200);
  show(stage, results(0, 30), 12);
  run(stage, 90);
  const standIn = () => stage.object.children.find(child => child.name === 'stand-in:found:d12')!;
  const from = standIn().position.distanceTo(hand.position);
  stage.give('d12', { id: 'new', object: hand });
  stage.show(null);
  run(stage, 15);
  assert.equal(drawn(stage).panels, 1, 'the others are gone');
  assert.ok(standIn().position.distanceTo(hand.position) < from * 0.2, 'almost there');
  assert.ok(stage.borrowed().has('new'), 'the one in the hand waits for it');
  run(stage, 30);
  assertNothing(stage, 'taken');
  assert.equal(stage.borrowed().size, 0);
});

test('putting it back before it arrives ends the flight', () => {
  const stage = createView();
  show(stage, results(0, 30), 12);
  run(stage, 90);
  stage.give('d12', { id: 'new', object: new THREE.Object3D() });
  stage.show(null);
  run(stage, 3);
  stage.emptyHand();
  run(stage, 30);
  assertNothing(stage, 'put back');
});

test('without animations it opens and closes at once', () => {
  const stage = createView();
  show(stage, results(0, 30), 3);
  run(stage, 2 * REACH + 2, false);
  assertRow(stage, 'open');
  stage.show(null);
  run(stage, 1, false);
  assertNothing(stage, 'closed');
});
