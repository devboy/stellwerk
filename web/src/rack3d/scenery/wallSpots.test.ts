import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { LAKE_BUILT } from '../../model/libraryCases.ts';
import { createCaseKit } from '../body/kit.ts';
import { buildCabinet } from '../cabinet.ts';
import { BACK_PIERS, planWorkspace, POSTER } from '../workspaceLayout.ts';
import { PICTURE, wallSpots } from './wallSpots.ts';

const cabinet = buildCabinet({ case: { banks: LAKE_BUILT.banks, rows: LAKE_BUILT.rows } } as Project, createCaseKit());

test('on every desk the pictures on the back wall hang whole, clear of the piers, the poster and each other', () => {
  for (let at = -2400; at <= 2400; at += 100) {
    const layout = planWorkspace(cabinet.bounds, undefined, [
      {
        min: { x: at - 250, y: cabinet.bounds.min.y, z: -100 },
        max: { x: at + 250, y: cabinet.bounds.min.y + 500, z: 100 },
      },
    ]);
    const spots = wallSpots(layout, false),
      behind = spots.filter(spot => spot.turn === 0),
      taken = [{ x: layout.poster.wide, width: POSTER.width }];
    assert.ok(spots.length >= 4, `no room for four at ${at}`);
    assert.ok(behind.length > 0, `none in view at ${at}`);
    for (const { x } of behind) {
      const [left, right] = [x - PICTURE.framed / 2, x + PICTURE.framed / 2];
      for (const side of [-1, 1]) {
        const pier = side * BACK_PIERS.offset;
        assert.ok(right < pier - BACK_PIERS.width / 2 || left > pier + BACK_PIERS.width / 2, `pier at ${at}: ${x}`);
      }
      assert.ok(left >= layout.room.minX && right <= layout.room.maxX, `wall at ${at}: ${x}`);
      for (const other of taken)
        assert.ok(Math.abs(x - other.x) >= (PICTURE.framed + other.width) / 2, `overlap at ${at}: ${x}`);
      taken.push({ x, width: PICTURE.framed });
    }
  }
});
