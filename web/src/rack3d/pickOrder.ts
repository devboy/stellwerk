/** Who gets the pointer where the rack at hand and the rest of the desk lie behind one another. */
import { studioId } from '../model/desk/decor.ts';
import { unscoped } from '../model/desk/ends.ts';
import type { DeskTarget } from '../views/desk.ts';
import type { CablePick } from './cablePicker.ts';

export type Met = { target: DeskTarget; distance: number };

/** Cables lie on panels and on each other; this much in front of one doesn't hide it. */
export const DEPTH_TOLERANCE_MM = 4;

/**
 * Who answers for the cable or plug the ray takes of all that hang there: the desk, or the rack at hand, and then only how
 * far off it is. One pick over all of them, so that a cable between things that only passes near never goes before one of
 * the rack that is under the pointer. `between` says whether a cable is one between things.
 */
export function whoseCable(
  { plug, cable }: CablePick,
  between: (cableId: string) => boolean,
): { desk: Under['cable']; own: number } {
  const found = plug ?? cable;
  if (!found) return { desk: null, own: Infinity };
  const { thing } = unscoped(found.cableId),
    { distance } = found;
  if (between(found.cableId))
    return {
      desk: {
        target: plug ? { on: 'plug', cable: found.cableId, side: plug.side } : { on: 'cable', cable: found.cableId },
        distance,
        across: !plug && found.exact,
      },
      own: Infinity,
    };
  return thing === null
    ? { desk: null, own: distance }
    : { desk: { target: { on: 'thing', thing }, distance }, own: Infinity };
}

/** How far along the ray the cable holder is still taken from: not past a cable that the pointer would choose. */
export const holderReach = (front: number, { plug, cable }: CablePick, holding: boolean) =>
  Math.min(front, (!holding && (plug ?? cable)?.distance) || Infinity);

export type Under = {
  /** A cable is in the hand. */
  holding: boolean;
  /** How far off the jack of the rack at hand under the pointer is, or null where there is none. */
  ownJack: number | null;
  /** How far off the nearest face or part of the rack at hand is. */
  own: number;
  /** How far off the cable holder is where the ray takes a cable from it, or null. */
  holder: number | null;
  /** What the ray meets on the fronts of the other things. */
  panel: Met | null;
  /** The cable or plug of the desk it meets, and whether the pointer is on a cable's own line. */
  cable: (Met & { across?: boolean }) | null;
  body(): Met | null;
  /** How far off the case of the rack at hand blocks the ray. */
  blocker(): number;
};

/**
 * What of the desk the pointer is on, or null where it is the rack's at hand. This is the order of everything under it:
 *
 * 1. The nearer along the ray wins.
 * 2. Among things about as far off, one with a use of its own (a jack, a knob, a cable, the cable holder) wins over one
 *    that is only chosen (a thing of the studio, the body of a case or device).
 *    What takes a cable out of the holder is never the holder itself, however far in front its body begins.
 * 3. With a cable in the hand a jack is what is wanted: one of the rack wins over whatever cable or thing lies in front
 *    of it, unless another jack is nearer.
 */
export function deskUnder({ holding, ownJack, own, holder, panel, cable, body, blocker }: Under): Met | null {
  if (holding && ownJack !== null && !(panel?.target.on === 'jack' && panel.distance <= ownJack)) return null;
  // A jack or a knob is small and wanted; a cable goes before the face it lies on, and with an empty hand before a jack
  // that it is drawn across.
  const covered = !holding && panel?.target.on === 'jack' && cable?.across && cable.distance <= panel.distance;
  const found = panel && panel.target.on !== 'thing' && !covered ? panel : (cable ?? panel);
  if (found && found.target.on !== 'thing')
    return found.distance <= Math.min(own, holder ?? Infinity) + DEPTH_TOLERANCE_MM ? found : null;
  // Every side of a thing is that thing, also where nothing is printed; the case at hand hides what is behind it.
  const solid = body(),
    nearest = solid && (!found || solid.distance < found.distance) ? solid : found,
    front = Math.min(own, blocker());
  if (!nearest || nearest.distance > front + DEPTH_TOLERANCE_MM) return null;
  if (holder !== null && nearest.target.on === 'thing' && nearest.target.thing === studioId('holder')) return null;
  // Only clearly in front of the holder does what is merely chosen go before it.
  return holder !== null && nearest.distance >= holder - DEPTH_TOLERANCE_MM ? null : nearest;
}
