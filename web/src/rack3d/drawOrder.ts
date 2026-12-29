/** The camera does not see this layer: what is on it keeps casting shadows and being picked, but others draw it. */
export const DRAWN_TOGETHER = 3;

/**
 * Draw order, front of the picture first: what is drawn early hides what is drawn late before its lighting is worked
 * out, and the prints cover most of the frame. Blended surfaces come after all solid ones, in the same order.
 */
export const DRAW_ORDER = {
  panel: 0,
  hardware: 10,
  blank: 20,
  cable: 30,
  case: 40,
  scenery: 50,
  rim: 60,
  outlined: 70,
  highlight: 200,
  /** What is seen through lies over everything, rings and frames too, so that it veils them and never hides them. */
  seeThrough: 210,
} as const;
