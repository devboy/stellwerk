import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { LAKE_BUILT } from '../../model/libraryCases.ts';
import { createCaseKit } from '../body/kit.ts';
import { buildCabinet } from '../cabinet.ts';
import { BACK_PIERS, planWorkspace } from '../workspaceLayout.ts';
import { SIDE_WALL } from './sideWall.ts';
import { AIR, lineHeight, wallRow, type Hung } from './wallRow.ts';

const cabinet = buildCabinet({ case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project, createCaseKit());
/** What the `wall` branch lists, and two of the user's own. */
const frames: Hung[] = [
  { width: 472, wall: 'right' },
  { width: 492, wall: 'right', group: 'tresor' },
  { width: 492, wall: 'right', group: 'tresor' },
  { width: 592, wall: 'left', group: 'berghain' },
  { width: 492, wall: 'left', group: 'berghain' },
  { width: 702, wall: 'right' },
  { width: 470, wall: 'right' },
  { width: 432, wall: 'back', place: 4, ours: true },
  { width: 408, wall: 'back', place: 1 },
  { width: 477, wall: 'back', place: 2, ours: true },
  { width: 408, wall: 'back', place: 3 },
];

test('on every desk pictures hang on one line with air around them, and a group side by side on one wall', () => {
  for (let at = -2400; at <= 2400; at += 100) {
    const layout = planWorkspace(cabinet.bounds, undefined, [
      {
        min: { x: at - 250, y: cabinet.bounds.min.y, z: -100 },
        max: { x: at + 250, y: cabinet.bounds.min.y + 500, z: 100 },
      },
    ]);
    const { room } = layout;
    const spots = wallRow(layout, frames);
    assert.equal(spots.filter(Boolean).length, frames.length, `all hung at ${at}`);
    const row = spots.map((spot, index) => ({ ...spot!, ...frames[index]! }));
    const edges = [0, ...SIDE_WALL.piers.flatMap(z => [z - SIDE_WALL.pier / 2, z + SIDE_WALL.pier / 2])];
    const beside = row.slice(-4).sort((one, two) => one.x - two.x),
      pier = BACK_PIERS.offset - BACK_PIERS.width / 2,
      middle = (room.minX + room.maxX) / 2;
    assert.deepEqual(
      beside.map(({ place }) => place),
      [1, 2, 3, 4],
      `in the order stated at ${at}`,
    );
    beside.forEach((spot, index) => {
      assert.equal(spot.turn, 0, `beside the rack at ${at}`);
      const next = beside[index + 1];
      if (next)
        assert.ok(Math.abs(next.x - spot.x - (next.width + spot.width) / 2 - AIR.apart) < 1e-6, `evenly at ${at}`);
    });
    assert.ok(beside[0]!.x - middle - beside[0]!.width / 2 >= -pier + AIR.edge - 1e-6, `left pier at ${at}`);
    assert.ok(beside[3]!.x - middle + beside[3]!.width / 2 <= pier - AIR.edge + 1e-6, `right pier at ${at}`);
    row.slice(0, -4).forEach((spot, index) => {
      assert.ok(Math.abs(spot.y - lineHeight(layout)) <= 30, `on the line at ${at}`);
      const from = spot.z - room.minZ - spot.width / 2,
        to = from + spot.width;
      for (const edge of [...edges, room.maxZ - room.minZ])
        assert.ok(edge <= from - AIR.edge || edge >= to + AIR.edge, `air to the edge ${edge} at ${at}: ${from}`);
      for (const other of row.slice(index + 1, -4)) {
        if (other.turn !== spot.turn) continue;
        const air = Math.abs(spot.z - other.z) - (spot.width + other.width) / 2,
          least = spot.group && spot.group === other.group ? AIR.together : AIR.apart;
        assert.ok(air >= least - 1e-6, `${air} between two at ${at}`);
      }
    });
    for (const [one, two] of [
      [1, 2],
      [3, 4],
    ] as const) {
      assert.equal(row[one]!.turn, row[two]!.turn, `one wall at ${at}`);
      const air = Math.abs(row[one]!.z - row[two]!.z) - (row[one]!.width + row[two]!.width) / 2;
      assert.ok(Math.abs(air - AIR.together) < 1e-6, `side by side at ${at}`);
    }
  }
});

test('the makers own alone close up to the right of the row, without the gaps of those missing', () => {
  const layout = planWorkspace(cabinet.bounds),
    whole = wallRow(layout, frames).slice(-4),
    own = wallRow(layout, [frames.at(-4)!, frames.at(-2)!]);
  assert.equal(own[0]!.x, whole[0]!.x, 'the first show stays at the right end');
  assert.ok(Math.abs(own[0]!.x - own[1]!.x - (432 + 477) / 2 - AIR.apart) < 1e-6, 'side by side');
});

test('a picture that no free stretch holds with its air is left off', () => {
  const [spot] = wallRow(planWorkspace(cabinet.bounds), [{ width: 2000, wall: 'right' }]);
  assert.equal(spot, undefined);
});

// What hangs where follows from the room and the pictures alone: there is nothing to tell it of a window.
const inputs: Parameters<typeof wallRow>['length'] = 2;

test('the walls take no window into account', () => {
  assert.equal(wallRow.length, inputs);
});
