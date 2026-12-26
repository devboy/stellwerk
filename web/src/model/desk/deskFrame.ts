/** The steel under the desk top, as boxes: what stands under the desk has to keep clear of all of it. */
import type { Rect } from './outline.ts';

const TUBE = 50;
const LEG_INSET = 62;
/** The low rail between the back legs: its middle above the floor, and its height and depth. */
export const FOOT_RAIL = { above: 170, height: TUBE * 0.8, depth: TUBE * 0.6 };

export type FrameBox = { size: readonly [number, number, number]; middle: readonly [number, number, number] };

/** How far behind the back edge of the desk top the front face of the low rail is. */
export const railFront = LEG_INSET + FOOT_RAIL.depth / 2;

/** The legs, the rails around them under the top, and the foot rail. `feet` are the heights the four legs stand on. */
export function deskFrame(desk: Rect, underside: number, floorY: number, feet: readonly number[]): FrameBox[] {
  const x = [desk.minX + LEG_INSET, desk.maxX - LEG_INSET],
    z = [desk.minZ + LEG_INSET, desk.maxZ - LEG_INSET],
    centerX = (desk.minX + desk.maxX) / 2,
    centerZ = (desk.minZ + desk.maxZ) / 2,
    across = x[1]! - x[0]! - TUBE,
    under = underside - TUBE / 2;
  return [
    ...x.flatMap((legX, column): FrameBox[] => [
      ...z.map((legZ, row): FrameBox => {
        const foot = feet[column * z.length + row]!;
        return { size: [TUBE, underside - foot, TUBE], middle: [legX, (underside + foot) / 2, legZ] };
      }),
      { size: [TUBE, TUBE, z[1]! - z[0]! - TUBE], middle: [legX, under, centerZ] },
    ]),
    ...z.map((railZ): FrameBox => ({ size: [across, TUBE, TUBE], middle: [centerX, under, railZ] })),
    { size: [across, FOOT_RAIL.height, FOOT_RAIL.depth], middle: [centerX, floorY + FOOT_RAIL.above, z[0]!] },
  ];
}

/** Where the four legs are, in the order `deskFrame` takes their feet. */
export const legSpots = (desk: Rect) =>
  [desk.minX + LEG_INSET, desk.maxX - LEG_INSET].flatMap(x =>
    [desk.minZ + LEG_INSET, desk.maxZ - LEG_INSET].map(z => ({ x, z })),
  );
