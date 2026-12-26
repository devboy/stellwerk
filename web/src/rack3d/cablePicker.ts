import { STACKABLE } from './plugShapes.ts';
import type { Ray, Vector3 } from 'three';
import type { CableSide } from '../model/cableInHand.ts';
import { JACKET_RADIUS, plugTail } from './cableBody.ts';
import type { CableAnchor } from './cableRoute.ts';

/** A cable to point at: the middle of its jacket and what its plugs sit on. */
export type PickCable = { id: string; centers: readonly Vector3[]; plugs: Readonly<Record<CableSide, CableAnchor>> };
export type CableHit = { cableId: string; distance: number; exact: boolean };
export type PlugHit = CableHit & { side: CableSide };
export type CablePick = { plug: PlugHit | null; cable: CableHit | null };

const PLUG_RADIUS = 4.2;
/** How close is close enough, in pixels. */
const PLUG_SLOP_PX = 5,
  CABLE_SLOP_PX = 8,
  EXACT_SLOP_PX = 1.5;

/** The nearest the ray comes to a stretch of cable: how far off it passes, and how far along the ray that is. */
function approach({ origin: o, direction: d }: Ray, a: Vector3, b: Vector3, out: { off: number; along: number }) {
  const ux = b.x - a.x,
    uy = b.y - a.y,
    uz = b.z - a.z,
    wx = a.x - o.x,
    wy = a.y - o.y,
    wz = a.z - o.z;
  const uu = ux * ux + uy * uy + uz * uz,
    ud = ux * d.x + uy * d.y + uz * d.z,
    uw = ux * wx + uy * wy + uz * wz,
    dw = d.x * wx + d.y * wy + d.z * wz;
  const across = uu - ud * ud;
  const part = across > 1e-9 ? Math.min(1, Math.max(0, (ud * dw - uw) / across)) : 0;
  const along = dw + ud * part;
  out.along = along;
  out.off =
    along <= 0
      ? Infinity
      : Math.hypot(wx + ux * part - d.x * along, wy + uy * part - d.y * along, wz + uz * part - d.z * along);
}

/**
 * Finds the plug and the cable a ray points at. `reach` is one pixel in millimetres per millimetre of distance, and
 * `isHidden` tells whether something solid stands in front of that distance.
 */
export function pickCables(
  ray: Ray,
  reach: number,
  cables: Iterable<PickCable>,
  isHidden: (distance: number) => boolean,
): CablePick {
  const pick: CablePick = { plug: null, cable: null },
    passes = { off: 0, along: 0 };
  let nearest = Infinity;
  for (const { id, centers, plugs } of cables) {
    for (const side of ['from', 'to'] as const) {
      const anchor = plugs[side],
        tail = plugTail(anchor).position;
      const middle = anchor.exit ? anchor.position.clone().addScaledVector(anchor.normal, STACKABLE.top / 2) : tail;
      for (const [a, b] of anchor.exit
        ? ([
            [anchor.position, anchor.position.clone().addScaledVector(anchor.normal, 10)],
            [middle, tail],
          ] as const)
        : ([[anchor.position, tail]] as const)) {
        approach(ray, a, b, passes);
        const { off, along } = passes,
          exact = off <= PLUG_RADIUS + reach * along * 0.5;
        if (
          off > PLUG_RADIUS + reach * along * PLUG_SLOP_PX ||
          (pick.plug?.exact && (!exact || along >= pick.plug.distance)) ||
          isHidden(along - PLUG_RADIUS)
        )
          continue;
        if (pick.plug && !exact && along >= pick.plug.distance) continue;
        pick.plug = { cableId: id, side, distance: along, exact };
      }
    }
    for (let index = 0; index < centers.length - 1; index += 2) {
      approach(ray, centers[index]!, centers[Math.min(centers.length - 1, index + 2)]!, passes);
      const { off, along } = passes,
        pixel = reach * along;
      if (off > JACKET_RADIUS + pixel * CABLE_SLOP_PX || off / pixel >= nearest || isHidden(along - JACKET_RADIUS))
        continue;
      nearest = off / pixel;
      pick.cable = { cableId: id, distance: along, exact: off <= JACKET_RADIUS + pixel * EXACT_SLOP_PX };
    }
  }
  return pick;
}

/** How far along the ray it meets the jacket of a cable itself, or Infinity where it passes by. */
export function jacketDistance(ray: Ray, centers: readonly Vector3[]): number {
  const passes = { off: 0, along: 0 };
  let nearest = Infinity;
  for (let index = 0; index < centers.length - 1; index += 1) {
    approach(ray, centers[index]!, centers[index + 1]!, passes);
    if (passes.off <= JACKET_RADIUS) nearest = Math.min(nearest, passes.along - JACKET_RADIUS);
  }
  return nearest;
}
