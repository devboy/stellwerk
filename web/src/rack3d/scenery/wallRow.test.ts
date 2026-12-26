import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { LAKE_BUILT } from '../../model/libraryCases.ts';
import { createCaseKit } from '../body/kit.ts';
import { buildCabinet } from '../cabinet.ts';
import { planWorkspace } from '../workspaceLayout.ts';
import { SIDE_WALL } from './sideWall.ts';
import { wallRow, type Hung } from './wallRow.ts';

const cabinet = buildCabinet({ case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project, createCaseKit());
const listed: Hung[] = [
  { width: 512, wall: 'right' },
  { width: 512, wall: 'right' },
  { width: 592, wall: 'left' },
  { width: 492, wall: 'left' },
];
const own: Hung = { width: 702, wall: 'right' };
const frames = [...listed, own, own, own, own];

test('on every desk the pictures hang on the side walls, on one line, apart and clear of the piers', () => {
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
    const row = spots.map((spot, index) => ({ ...spot!, width: frames[index]!.width }));
    assert.equal(new Set(row.map(spot => spot.y)).size, 1, `one line at ${at}`);
    row.forEach((spot, index) => {
      assert.notEqual(spot.turn, 0, `on a side wall at ${at}`);
      const from = spot.z - room.minZ - spot.width / 2,
        to = from + spot.width;
      assert.ok(from >= 0 && to <= room.maxZ - room.minZ, `wall at ${at}: ${from}`);
      for (const pier of SIDE_WALL.piers)
        assert.ok(to <= pier - SIDE_WALL.pier / 2 || from >= pier + SIDE_WALL.pier / 2, `pier at ${at}: ${from}`);
      for (const other of row.slice(index + 1))
        if (other.turn === spot.turn)
          assert.ok(Math.abs(spot.z - other.z) >= (spot.width + other.width) / 2, `overlap at ${at}: ${from}`);
    });
  }
});
