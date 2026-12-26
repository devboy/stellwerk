/** What happens to a picture after it was taken. Every value at 0 leaves it as it is. */
export type Look = {
  /** From -1 for cold to 1 for warm. */
  warmth: number;
  contrast: number;
  saturation: number;
  /** How far bright things shine into their surroundings. */
  bloom: number;
  /** How much of that light falls on the surfaces nearby. */
  spill: number;
};
export const NEUTRAL_LOOK: Look = { warmth: 0, contrast: 0, saturation: 0, bloom: 0, spill: 0 };
