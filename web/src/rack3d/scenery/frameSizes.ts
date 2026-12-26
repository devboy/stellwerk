export type PrintSize = { width: number; height: number };

/** The mount around a print, and the face and depth of the rails around that. */
export const BORDER = 28;
export const RAIL = { width: 18, depth: 34 };

/** How much wall a print takes in its frame. */
export const frameSize = ({ width, height }: PrintSize): PrintSize => ({
  width: width + (BORDER + RAIL.width) * 2,
  height: height + (BORDER + RAIL.width) * 2,
});
