import assert from 'node:assert/strict';
import test from 'node:test';
import { LAKE_BUILT } from '../model/libraryCases.ts';
import type { Project } from '../generated/contracts.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet } from './cabinet.ts';
import { BACK_PIERS, planRack, planWorkspace, POSTER, standingHeight, type GearFootprint } from './workspaceLayout.ts';

const cabinet = buildCabinet({ case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project, createCaseKit());
const module = (id: string, width = 60.96): GearFootprint => ({ id, width, depth: 128.5 });

test('the case stands centred on one 2000 x 900 x 740 mm desk', () => {
  const { desk, floorY } = planWorkspace(cabinet.bounds);
  assert.equal(desk.topY, cabinet.bounds.min.y);
  assert.ok(Math.abs(desk.maxX - desk.minX - 2000) < 1e-6);
  assert.ok(Math.abs(desk.maxZ - desk.minZ - 900) < 1e-6);
  assert.ok(Math.abs(desk.topY - floorY - 740) < 1e-6);
  assert.ok(Math.abs((desk.minX + desk.maxX) / 2 - (cabinet.bounds.min.x + cabinet.bounds.max.x) / 2) < 1e-6);
  assert.ok(desk.minZ < cabinet.bounds.min.z && desk.maxZ > cabinet.bounds.max.z);
});

test('gear lies on the desk beside the case without touching, in a stable order', () => {
  const gear = Array.from({ length: 9 }, (_, index) => module(`m${index}`, 40 + index * 12));
  const beside = planRack(cabinet.bounds, gear),
    layout = planWorkspace(cabinet.bounds, beside);
  const slots = [...beside.gear.values()];
  assert.deepEqual(
    slots.map(slot => slot.id),
    gear.map(item => item.id),
  );
  for (const slot of slots) {
    assert.ok(slot.x > cabinet.bounds.max.x && slot.x + slot.width <= layout.desk.maxX);
    assert.ok(slot.z >= layout.desk.minZ && slot.z + slot.depth <= layout.desk.maxZ);
    for (const other of slots)
      if (other !== slot) {
        assert.ok(
          slot.x + slot.width <= other.x ||
            other.x + other.width <= slot.x ||
            slot.z + slot.depth <= other.z ||
            other.z + other.depth <= slot.z,
          `${slot.id} overlaps ${other.id}`,
        );
      }
  }
  assert.deepEqual(planRack(cabinet.bounds, [...gear, module('last')]).gear.get('m3'), beside.gear.get('m3'));
});

test('gear on the desk keeps its place while other gear comes, goes or outgrows the desk', () => {
  const start = [module('a'), module('b', 120), module('c', 90)];
  const before = planRack(cabinet.bounds, start),
    { gear } = before;
  const assertKept = (footprints: GearFootprint[]) => {
    const next = planRack(cabinet.bounds, footprints, before).gear;
    for (const item of footprints) if (gear.has(item.id)) assert.deepEqual(next.get(item.id), gear.get(item.id));
    const slots = [...next.values()];
    slots.forEach((slot, index) =>
      slots
        .slice(index + 1)
        .forEach(other =>
          assert.ok(
            slot.x + slot.width <= other.x ||
              other.x + other.width <= slot.x ||
              slot.z + slot.depth <= other.z ||
              other.z + other.depth <= slot.z,
            `${slot.id} overlaps ${other.id}`,
          ),
        ),
    );
  };
  assertKept([module('new'), ...start]);
  assertKept([start[1]!, start[2]!]);
  assertKept([...Array.from({ length: 40 }, (_, index) => module(`m${index}`, 120)), ...start]);
});

test('the desk grows only when gear does not fit', () => {
  const deskOf = (gear: GearFootprint[]) => planWorkspace(cabinet.bounds, planRack(cabinet.bounds, gear)).desk;
  const empty = planWorkspace(cabinet.bounds).desk,
    few = deskOf([module('a'), module('b')]);
  assert.equal(few.maxX, empty.maxX);
  const gear = Array.from({ length: 40 }, (_, index) => module(`m${index}`, 120)),
    many = deskOf(gear);
  assert.ok(many.maxX > few.maxX);
  assert.equal(many.minX, few.minX);
  assert.ok([...planRack(cabinet.bounds, gear).gear.values()].every(slot => slot.x + slot.width <= many.maxX));
});

test('tweeters sit 1200 mm above the floor and both speakers aim at the listener', () => {
  const { speakers, floorY, listener } = planWorkspace(cabinet.bounds);
  for (const { x, z, yaw, tweeterY } of speakers) {
    assert.ok(Math.abs(tweeterY - floorY - 1200) < 1e-6);
    const reach = Math.hypot(listener.x - x, listener.z - z);
    assert.ok(Math.hypot(x + Math.sin(yaw) * reach - listener.x, z + Math.cos(yaw) * reach - listener.z) < 1e-6);
    assert.ok(Math.abs(x) - 110 > cabinet.bounds.max.x, 'speaker stands clear of the case');
  }
});

test('feet stand on the rug where it lies and on the floor elsewhere', () => {
  const layout = planWorkspace(cabinet.bounds);
  const { rug, floorY } = layout;
  assert.equal(standingHeight(layout, 0, (rug.minZ + rug.maxZ) / 2), floorY + rug.thickness);
  assert.equal(standingHeight(layout, 0, rug.minZ - 1), floorY);
});

/** Something of a skiff's size, or tall as a case, this far to the side of the first rack. */
const beside = (x: number, height: number) => ({
  min: { x: x - 250, y: cabinet.bounds.min.y, z: -100 },
  max: { x: x + 250, y: cabinet.bounds.min.y + height, z: 100 },
});

test('under the smallest desk the room is as it was', () => {
  const { room, rug, poster, speakers } = planWorkspace(cabinet.bounds);
  assert.deepEqual([room.minX, room.maxX, rug.minX, rug.maxX], [-2700, 2700, -1600, 1600]);
  // Beside the case as far as it takes the speakers.
  assert.deepEqual(poster, { wide: -speakers[0]!.x * 2 - POSTER.usual, narrow: speakers[0]!.x });
});

test('on every desk the poster hangs whole between the piers and the walls, and the rug shows all around it', () => {
  for (let at = -2400; at <= 2400; at += 100)
    for (const height of [80, 500]) {
      const { room, rug, desk, poster } = planWorkspace(cabinet.bounds, undefined, [beside(at, height)]);
      for (const x of Object.values(poster)) {
        const [left, right] = [x - POSTER.width / 2, x + POSTER.width / 2];
        for (const side of [-1, 1]) {
          const pier = side * BACK_PIERS.offset;
          assert.ok(right < pier - BACK_PIERS.width / 2 || left > pier + BACK_PIERS.width / 2, `pier at ${at}: ${x}`);
        }
        assert.ok(left >= room.minX && right <= room.maxX, `wall at ${at}: ${x}`);
      }
      assert.ok(rug.minX <= desk.minX - 500 && rug.maxX >= desk.maxX + 500, `rug at ${at}`);
      assert.ok(room.minX <= desk.minX - 900 && room.maxX >= desk.maxX + 900, `room at ${at}`);
    }
});
