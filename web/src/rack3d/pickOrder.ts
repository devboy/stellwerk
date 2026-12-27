/** Who gets the pointer where the rack at hand and the rest of the desk lie behind one another. */
import type { DeskTarget } from '../views/desk.ts';

export type Met = { target: DeskTarget; distance: number };

/** Cables lie on panels and on each other; this much in front of one doesn't hide it. */
export const DEPTH_TOLERANCE_MM = 4;

export type Under = {
  /** A cable is in the hand. */
  holding: boolean;
  /** How far off the jack of the rack at hand under the pointer is, or null where there is none. */
  ownJack: number | null;
  /** How far off the nearest face or part of the rack at hand is. */
  own: number;
  /** What the ray meets on the fronts of the other things. */
  panel: Met | null;
  /** The cable or plug of the desk it meets. */
  cable: Met | null;
  body(): Met | null;
  /** How far off the case of the rack at hand blocks the ray. */
  blocker(): number;
};

/**
 * What of the desk the pointer is on, or null where it is the rack's at hand. With a cable in the hand a jack is what is
 * wanted: one of the rack wins over whatever cable or thing lies in front of it, unless another jack is nearer.
 */
export function deskUnder({ holding, ownJack, own, panel, cable, body, blocker }: Under): Met | null {
  if (holding && ownJack !== null && !(panel?.target.on === 'jack' && panel.distance <= ownJack)) return null;
  // A jack or a knob is small and wanted; a cable goes before the face it lies on.
  const found = panel && panel.target.on !== 'thing' ? panel : (cable ?? panel);
  if (found && found.target.on !== 'thing') return found.distance <= own + DEPTH_TOLERANCE_MM ? found : null;
  // Every side of a thing is that thing, also where nothing is printed; the case at hand hides what is behind it.
  const solid = body(),
    nearest = solid && (!found || solid.distance < found.distance) ? solid : found,
    front = Math.min(own, blocker());
  return nearest && nearest.distance <= front + DEPTH_TOLERANCE_MM ? nearest : null;
}
