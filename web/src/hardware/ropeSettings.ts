export const ROPE_POINTS = 44;
export const STEP_S = 1 / 240;
/** After a pause, such as a hidden tab, the cable goes on from where it was instead of catching up. */
export const LONGEST_PAUSE_S = 0.1;
export const GRAVITY = 7000;
export const AIR_DRAG = 4.2;
/** So much that a cable only sinks into place. */
export const STILL_DRAG = 40;
export const FRICTION = 0.25;
export const PASSES = 10;
/** How strongly the jacket resists being bent over a few segments. */
export const BENDING = [
  [2, 0.5],
  [5, 0.22],
  [11, 0.05],
] as const;
/** Short cables have short segments, over which the same jacket bends more easily. */
export const FULLY_STIFF_SEGMENT = 5;
export const SHORTEST = 48;
/** The stretches of a cable, in bend radii, over which it is kept from bending more tightly than that radius. */
/** How much of a bend radius the jacket goes straight out of a plug before it bends. */
export const STRAIGHT_LEAD = 0.6;
/** The stretches of a cable, in bend radii, over which it is kept from bending more tightly than that radius. */
export const BEND_ARCS = [0.5, 1, 2] as const;
/** What hangs from a plug whose other end is free. */
export const HANGING_LENGTH = 210;
export const PAY_OUT = 14,
  TAKE_IN = 4;
export const REST_SPEED = 3;
export const REST_AFTER_S = 0.2;
