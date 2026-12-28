/** How a hand moves, in the terms it is measured in. */

/** The way covered after this part of a movement that starts and stops with neither a jump in speed nor in force. */
export const minimumJerk = (part: number) => {
  const at = Math.max(0, Math.min(1, part));
  return at ** 3 * (10 - 15 * at + 6 * at ** 2);
};

/** Seconds a move takes by Fitts's law: the further and the smaller the thing, the longer. */
export const fittsSeconds = (distance: number, width: number) => 0.14 + 0.13 * Math.log2(distance / width + 1);
