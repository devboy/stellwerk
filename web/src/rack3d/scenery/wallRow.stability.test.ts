import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { LAKE_BUILT } from '../../model/libraryCases.ts';
import { createCaseKit } from '../body/kit.ts';
import { buildCabinet } from '../cabinet.ts';
import { BACK_PIERS, planWorkspace, type WorkspaceLayout } from '../workspaceLayout.ts';
import { frameSize } from './frameSizes.ts';
import { ALONE, ROW_HEIGHT, wallRow, type Hung } from './wallRow.ts';
import { SPEAKER } from './speakers.ts';

const cabinet = buildCabinet({ case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project, createCaseKit());
const front = (ratio: number, place: number): Hung => ({
  width: frameSize({ width: ratio * ROW_HEIGHT, height: ROW_HEIGHT }).width,
  wall: 'back',
  place,
  ours: true,
});
const frames: Hung[] = [
  front(ALONE.width / ALONE.height, 4),
  front(0.8, 2),
  { width: 492, wall: 'right', group: 'tresor' },
  { width: 492, wall: 'right', group: 'tresor' },
  { width: 592, wall: 'left', group: 'berghain' },
  { width: 408, wall: 'back', place: 1 },
  { width: 408, wall: 'back', place: 3 },
];
/** A thing on the desk, this far to the right of the first rack and this far behind it. */
const device = (x: number, z = 0) => ({
  min: { x: x - 150, y: cabinet.bounds.min.y, z: z - 100 },
  max: { x: x + 150, y: cabinet.bounds.min.y + 80, z: z + 100 },
});
/** One rack, with up to six devices, and with two or three racks. */
const desks = [
  [],
  ...[1, 2, 3, 4, 5, 6].map(count => Array.from({ length: count }, (_, index) => device(500 + index * 330))),
  [device(900), device(-900)],
  [device(900), device(-900), device(1900)],
  [device(700, -500)],
].map(others => planWorkspace(cabinet.bounds, undefined, others));

const size = ({ minX, maxX, minZ, maxZ }: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
  [maxX - minX, maxZ - minZ, minX].join();
/** The room lies about the middle of the desk, so places are told from there. */
const middle = ({ minX, maxX }: { minX: number; maxX: number }) => (minX + maxX) / 2;
const hung = (layout: WorkspaceLayout) =>
  wallRow(layout, frames).map(
    spot =>
      spot && {
        ...spot,
        x: spot.x - middle(layout.room),
        y: spot.y - layout.floorY,
        z: spot.z - layout.room.minZ,
      },
  );
const beside = (layout: WorkspaceLayout) => layout.speakers.map(({ x, z }) => ({ x: x - middle(layout.desk), z }));

test('what is added without the desk growing moves neither speakers nor pictures', () => {
  const [bare] = desks,
    one = planWorkspace(cabinet.bounds, undefined, [device(420, 150)]);
  assert.equal(one.desk.maxX - one.desk.minX, bare!.desk.maxX - bare!.desk.minX);
  assert.deepEqual(beside(one), beside(bare!));
  assert.deepEqual(hung(one), hung(bare!));
});

test('speakers follow the desk and pictures the room, and nothing else', () => {
  for (const one of desks)
    for (const other of desks) {
      if (size(one.desk) === size(other.desk)) assert.deepEqual(beside(one), beside(other));
      if (size(one.room) === size(other.room)) assert.deepEqual(hung(one), hung(other));
    }
});

test('the row on the back wall stays where it is and nothing stands before it as seen from the seat', () => {
  const places = new Set<string>();
  for (const layout of desks) {
    const { room, listener, speakers, floorY } = layout;
    const all = wallRow(layout, frames),
      row = [all[5]!, all[1]!, all[6]!, all[0]!];
    places.add(row.map(spot => (spot!.x - middle(room)).toFixed(3)).join());
    assert.ok(
      row.every((spot, index) => !index || spot!.x > row[index - 1]!.x),
      'left to right as stated',
    );
    assert.equal(new Set(row.map(spot => spot!.y)).size, 1, 'one line');
    const left = all[5]!.x - frames[5]!.width / 2,
      right = all[0]!.x + frames[0]!.width / 2,
      bottom = all[0]!.y - frameSize({ width: 0, height: ROW_HEIGHT }).height / 2;
    assert.ok(right - middle(room) <= BACK_PIERS.offset - BACK_PIERS.width / 2, 'clear of the pillar');
    const { deskPlant, deskLamp, floorLamp } = layout;
    const standing = [
      ...speakers.map(({ x, z, tweeterY }) => ({ x, z, half: SPEAKER.width / 2, top: tweeterY + SPEAKER.height / 2 })),
      deskPlant && { ...deskPlant, half: 170, top: deskPlant.y + 420 },
      deskLamp && { ...deskLamp, half: 60, top: deskLamp.y + 210 },
      { ...floorLamp, half: 150, top: floorY + 1420 },
    ];
    for (const thing of standing) {
      if (!thing) continue;
      const { x, z, half, top } = thing,
        /** How a place this near the wall is carried onto it, seen from the seat. */
        spread = (listener.z - room.minZ) / (listener.z - z),
        on = (at: number) => listener.x + (at - listener.x) * spread,
        reaches = listener.y + (top - listener.y) * spread;
      assert.ok(on(x - half) >= right || on(x + half) <= left || reaches <= bottom, `${x}: ${on(x - half)}`);
    }
  }
  assert.equal(places.size, 1);
});

test('at every desk the speakers stand beyond its ends, clear of floor plant and lamp, and no case at an end hides them', () => {
  for (const { desk, speakers, listener, floorPlant, floorLamp } of desks) {
    const [left, right] = speakers as [(typeof speakers)[number], (typeof speakers)[number]];
    /** Half of what a foot takes from side to side, turned as it is. */
    const half = ({ yaw }: (typeof speakers)[number]) => 140 * Math.abs(Math.cos(yaw)) + 150 * Math.abs(Math.sin(yaw));
    assert.ok(left.x + half(left) < desk.minX && right.x - half(right) > desk.maxX, 'clear of the desk');
    assert.ok(Math.abs(left.x + right.x - desk.minX - desk.maxX) < 1e-6, 'alike on both sides');
    assert.ok(left.x - half(left) - floorPlant.x > 400, 'the plant');
    assert.ok(Math.abs(floorLamp.z - right.z) > 600, 'the lamp');
    /** How far to the side something is seen from the seat, for each millimetre ahead. */
    const bearing = (x: number, z: number) => Math.abs(x - listener.x) / (listener.z - z);
    // The back corner of a case that reaches the margin the desk leaves at its ends.
    const corner = bearing(desk.maxX - 150, desk.minZ + 130);
    assert.ok(
      bearing(right.x - SPEAKER.width / 2, right.z) > corner,
      `behind a case on a desk ${desk.maxX - desk.minX} wide`,
    );
  }
});
