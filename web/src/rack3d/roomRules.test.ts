import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { LAKE_BUILT } from '../model/libraryCases.ts';
import type { Case, Project } from '../generated/contracts.ts';
import { PALETTE } from '../model/cableColor.ts';
import { skiffCase } from '../model/skiffCase.ts';
import { travelCase } from '../model/travelCase.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet, type Cabinet } from './cabinet.ts';
import { createCableStand } from './cableStand.ts';
import { DESK_LAMP } from './scenery/fixtures.ts';
import { SPEAKER } from './scenery/speakers.ts';
import { planRack, planWorkspace, type WorkspaceLayout } from './workspaceLayout.ts';

const own = { case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project;
const travel = [42, 84, 104, 126, 168, 208].flatMap(hp =>
  [1, 2, 3, 4, 5, 6].flatMap(rows =>
    [false, true].map(base => ({
      name: `${hp} HP x ${rows}${base ? ' with base' : ''}`,
      project: { case: { body: 'travel', ...travelCase({ hp, rows, base }) } as Case } as Project,
    })),
  ),
);
const skiffs = [42, 84, 168].flatMap(hp =>
  [1, 2].flatMap(rows =>
    [0, 15].map(tilt => ({
      name: `skiff ${hp} HP x ${rows} at ${tilt}°`,
      project: { case: { body: 'skiff', ...skiffCase({ hp, rows, depth: 45, tilt }) } as Case } as Project,
    })),
  ),
);
const sizes = [{ name: 'fixed case', project: own }, ...travel, ...skiffs];

const gear = Array.from({ length: 14 }, (_, index) => ({
  id: `gear-${index}`,
  width: 40 + (index % 5) * 30,
  depth: 128.5,
}));

const box = (minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number) =>
  new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
const round = (x: number, y: number, z: number, radius: number, height: number) =>
  box(x - radius, x + radius, y, y + height, z - radius, z + radius);

/** What stands around the case, roomy enough for everything that belongs to it. */
function surroundings({ speakers, deskLamp, deskPlant, floorPlant, floorLamp, floorY }: WorkspaceLayout) {
  return [
    ...speakers.map(({ x, z, yaw, tweeterY }, index) => {
      const speaker = box(
        -SPEAKER.width / 2,
        SPEAKER.width / 2,
        tweeterY - 262,
        tweeterY - 262 + SPEAKER.height,
        -SPEAKER.depth / 2,
        SPEAKER.depth / 2,
      ).applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z));
      return { name: `speaker ${index}`, space: speaker };
    }),
    { name: 'desk lamp', space: round(deskLamp!.x, deskLamp!.y, deskLamp!.z, DESK_LAMP.base, DESK_LAMP.height) },
    { name: 'desk plant', space: round(deskPlant!.x, deskPlant!.y, deskPlant!.z, 150, 380) },
    { name: 'floor plant', space: round(floorPlant.x, floorY, floorPlant.z, 300, floorPlant.height) },
    { name: 'floor lamp', space: round(floorLamp.x, floorY, floorLamp.z, 150, 1420) },
  ];
}

/** Each part of the case on its own, a repeated one in each of its places. */
function partsOf({ object }: Cabinet) {
  object.updateMatrixWorld(true);
  const parts: THREE.Box3[] = [],
    place = new THREE.Matrix4();
  object.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.computeBoundingBox();
    if (!(child instanceof THREE.InstancedMesh)) {
      parts.push(child.geometry.boundingBox!.clone().applyMatrix4(child.matrixWorld));
      return;
    }
    for (let index = 0; index < child.count; index += 1) {
      child.getMatrixAt(index, place);
      parts.push(child.geometry.boundingBox!.clone().applyMatrix4(place.premultiply(child.matrixWorld)));
    }
  });
  return parts;
}

/** The parts of the holder as they hang at rest; its bounds also allow for the cables swinging. */
function atRest(object: THREE.Object3D) {
  object.updateMatrixWorld(true);
  const parts: THREE.Box3[] = [];
  object.traverse(child => {
    if (child instanceof THREE.Mesh)
      parts.push(
        new THREE.Box3()
          .setFromBufferAttribute(child.geometry.getAttribute('position'))
          .applyMatrix4(child.matrixWorld),
      );
  });
  return parts;
}

/** Whether two things share more than a touch. */
const overlap = (a: THREE.Box3, b: THREE.Box3, touch = 0.5) =>
  (['x', 'y', 'z'] as const).every(
    axis => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) > touch,
  );

test('at every size nothing around the case touches it or anything else, and everything stands on something', () => {
  const kit = createCaseKit(),
    stand = createCableStand(PALETTE);
  for (const { name, project } of sizes) {
    const cabinet = buildCabinet(project, kit),
      beside = planRack(cabinet.bounds, gear),
      layout = planWorkspace(cabinet.bounds, beside),
      { desk } = layout;
    stand.arrange(cabinet, desk.topY);
    while (stand.step(0.1, false));
    const holder = atRest(stand.object),
      around = surroundings(layout);
    const things = [...around, { name: 'case', space: cabinet.bounds }];
    things.forEach((thing, index) =>
      things
        .slice(index + 1)
        .forEach(other =>
          assert.ok(!overlap(thing.space, other.space), `${name}: the ${thing.name} is in the ${other.name}`),
        ),
    );
    for (const { name: other, space } of around)
      assert.ok(
        holder.every(part => !overlap(part, space)),
        `${name}: the cable holder is in the ${other}`,
      );
    // It is screwed to the side, so the rims there touch its flange.
    for (const part of partsOf(cabinet))
      assert.ok(
        holder.every(held => !overlap(held, part, 2)),
        `${name}: the cable holder is in the case at y ${part.min.y.toFixed(0)}`,
      );
    for (const slot of beside.gear.values()) {
      const { min: from, max: to } = cabinet.bounds;
      assert.ok(
        slot.x >= desk.minX &&
          slot.x + slot.width <= desk.maxX &&
          slot.z >= desk.minZ &&
          slot.z + slot.depth <= desk.maxZ &&
          (slot.x >= to.x || slot.x + slot.width <= from.x || slot.z >= to.z || slot.z + slot.depth <= from.z),
        `${name}: ${slot.id} is not on the desk beside the case`,
      );
    }
    const { min, max } = cabinet.bounds;
    assert.ok(
      min.x > desk.minX && max.x < desk.maxX && min.z > desk.minZ && max.z < desk.maxZ,
      `${name}: the case hangs over the desk`,
    );
    assert.equal(min.y, desk.topY, `${name}: the case does not stand on the desk`);
    assert.ok(
      // Beside a low case it stands on the desk; elsewhere it hangs clear of it.
      holder.every(part => part.min.y > desk.topY - 0.01 && part.max.x < 0),
      `${name}: the cable holder is not on the left side of the case`,
    );
    assert.ok(layout.room.ceilingY - max.y > 400, `${name}: the case comes too close to the ceiling`);
    cabinet.dispose();
  }
  stand.dispose();
  kit.dispose();
});

test('a fixed case keeps its arrangement', () => {
  const cabinet = buildCabinet(own, createCaseKit()),
    layout = planWorkspace(cabinet.bounds);
  assert.deepEqual([layout.desk.minX, layout.desk.minZ, layout.desk.maxZ].map(Math.round), [-1000, -223, 677]);
  assert.deepEqual(
    layout.speakers.map(({ x }) => Math.round(x * 10) / 10),
    [-1280, 1280],
  );
  const stand = createCableStand(PALETTE);
  stand.arrange(cabinet, layout.desk.topY);
  assert.equal(Math.round(stand.object.position.y - layout.desk.topY), 232);
});

test('the room only moves out for a case that needs it', () => {
  const kit = createCaseKit();
  const layoutOf = (hp: number) => {
    const cabinet = buildCabinet(
      { case: { body: 'travel', ...travelCase({ hp, rows: 2, base: false }) } as Case } as Project,
      kit,
    );
    return planWorkspace(cabinet.bounds);
  };
  assert.deepEqual(layoutOf(42).speakers, layoutOf(104).speakers);
  assert.ok(layoutOf(208).speakers[1]!.x > layoutOf(104).speakers[1]!.x);
  assert.ok(layoutOf(208).desk.maxX > layoutOf(104).desk.maxX);
});
