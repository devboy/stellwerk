import assert from 'node:assert/strict';
import test from 'node:test';
import { LAKE_BUILT } from '../model/libraryCases.ts';
import type { Project } from '../generated/contracts.ts';
import { createCaseKit } from './body/kit.ts';
import { buildCabinet } from './cabinet.ts';
import { planWorkspace, standingHeight, type GearFootprint } from './workspaceLayout.ts';

const cabinet = buildCabinet({ case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project, createCaseKit());
const module = (id: string, width = 60.96): GearFootprint => ({ id, width, depth: 128.5 });

test('the case stands centred on one 2000 x 900 x 740 mm desk', () => {
  const { desk, floorY } = planWorkspace(cabinet.bounds, []);
  assert.equal(desk.topY, cabinet.bounds.min.y);
  assert.ok(Math.abs(desk.maxX - desk.minX - 2000) < 1e-6);
  assert.ok(Math.abs(desk.maxZ - desk.minZ - 900) < 1e-6);
  assert.ok(Math.abs(desk.topY - floorY - 740) < 1e-6);
  assert.ok(Math.abs((desk.minX + desk.maxX) / 2 - (cabinet.bounds.min.x + cabinet.bounds.max.x) / 2) < 1e-6);
  assert.ok(desk.minZ < cabinet.bounds.min.z && desk.maxZ > cabinet.bounds.max.z);
});

test('gear lies on the desk beside the case without touching, in a stable order', () => {
  const gear = Array.from({ length: 9 }, (_, index) => module(`m${index}`, 40 + index * 12));
  const layout = planWorkspace(cabinet.bounds, gear);
  const slots = [...layout.gear.values()];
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
  assert.deepEqual(planWorkspace(cabinet.bounds, [...gear, module('last')]).gear.get('m3'), layout.gear.get('m3'));
});

test('gear on the desk keeps its place while other gear comes, goes or outgrows the desk', () => {
  const start = [module('a'), module('b', 120), module('c', 90)];
  const before = planWorkspace(cabinet.bounds, start),
    { gear } = before;
  const assertKept = (footprints: GearFootprint[]) => {
    const next = planWorkspace(cabinet.bounds, footprints, before).gear;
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
  const few = planWorkspace(cabinet.bounds, [module('a'), module('b')]);
  assert.equal(few.desk.maxX, planWorkspace(cabinet.bounds, []).desk.maxX);
  const many = planWorkspace(
    cabinet.bounds,
    Array.from({ length: 40 }, (_, index) => module(`m${index}`, 120)),
  );
  assert.ok(many.desk.maxX > few.desk.maxX);
  assert.equal(many.desk.minX, few.desk.minX);
  assert.ok([...many.gear.values()].every(slot => slot.x + slot.width <= many.desk.maxX));
});

test('tweeters sit 1200 mm above the floor and both speakers aim at the listener', () => {
  const { speakers, floorY, listener } = planWorkspace(cabinet.bounds, []);
  for (const { x, z, yaw, tweeterY } of speakers) {
    assert.ok(Math.abs(tweeterY - floorY - 1200) < 1e-6);
    const reach = Math.hypot(listener.x - x, listener.z - z);
    assert.ok(Math.hypot(x + Math.sin(yaw) * reach - listener.x, z + Math.cos(yaw) * reach - listener.z) < 1e-6);
    assert.ok(Math.abs(x) - 110 > cabinet.bounds.max.x, 'speaker stands clear of the case');
  }
});

test('feet stand on the rug where it lies and on the floor elsewhere', () => {
  const layout = planWorkspace(cabinet.bounds, []);
  const { rug, floorY } = layout;
  assert.equal(standingHeight(layout, 0, (rug.minZ + rug.maxZ) / 2), floorY + rug.thickness);
  assert.equal(standingHeight(layout, 0, rug.minZ - 1), floorY);
});
