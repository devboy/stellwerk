/** The steps in which things stand and turn on the desk. */
import { DESK_GRID, type Place } from '../../generated/contracts.ts';

const TURNS = 360 / DESK_GRID.turnDeg;

// Adding zero turns a -0 into 0, which would otherwise be a place of its own.
export const snapped = (mm: number, to: (steps: number) => number = Math.round) =>
  to(mm / DESK_GRID.stepMm) * DESK_GRID.stepMm + 0;

export const snappedPlace = (place: Place): Place => ({ ...place, x: snapped(place.x), z: snapped(place.z) });

/** The turn this many steps on, back at 0 after a whole circle. */
export const turnedBy = (turn: number, steps: number) => (((turn + steps) % TURNS) + TURNS) % TURNS;

/** A turn as an angle about the upright axis, in radians. */
export const yawOf = (turn = 0) => (turn * DESK_GRID.turnDeg * Math.PI) / 180;
