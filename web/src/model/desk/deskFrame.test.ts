import assert from 'node:assert/strict';
import test from 'node:test';
import { DESK_LIMITS } from '../../generated/contracts.ts';
import { SUBWOOFER, subwooferPlace } from './decor.ts';
import { deskFrame, legSpots } from './deskFrame.ts';

const floorY = 0,
  underside = 700;
/** Its foam pad is part of it. */
const HEIGHT = SUBWOOFER.height + 12;

test('the subwoofer meets no part of the smallest, a middle and the largest desk, and has air around it', () => {
  const { widthMm, depthMm } = DESK_LIMITS;
  for (const [width, depth] of [
    [widthMm.min, depthMm.min],
    [(widthMm.min + widthMm.max) / 2, (depthMm.min + depthMm.max) / 2],
    [widthMm.max, depthMm.max],
  ] as const) {
    const desk = { minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 };
    const { x, z } = subwooferPlace(desk);
    const middle = [x, floorY + HEIGHT / 2, z],
      size = [SUBWOOFER.width, HEIGHT, SUBWOOFER.depth];
    assert.ok(middle[1]! + size[1]! / 2 < underside - 30, 'under the top');
    for (const part of deskFrame(
      desk,
      underside,
      floorY,
      legSpots(desk).map(() => floorY),
    )) {
      const apart = [0, 1, 2].map(
        axis => Math.abs(part.middle[axis]! - middle[axis]!) - (part.size[axis]! + size[axis]!) / 2,
      );
      assert.ok(Math.max(...apart) >= 30, `${width} x ${depth}: ${part.middle.join()} is in it`);
    }
    assert.ok(x - SUBWOOFER.width / 2 > 250, 'right of the feet');
    assert.ok(z < desk.minZ + depth / 2, 'in the back half, behind the knees');
  }
});
