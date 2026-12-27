import type { Covered } from './covered.ts';

/** Where a bar stands: its distances from the edges of the picture. It is as wide as its words, centred in between. */
export type BarPlace = { top: number; left: number; right: number };

/** At the top of what nothing lies over. */
export const barPlace = ({ top, left, right }: Covered, gap: number): BarPlace => ({
  top: top + gap,
  left: left + gap,
  right: right + gap,
});
