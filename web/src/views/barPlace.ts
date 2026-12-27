import type { Covered } from './covered.ts';

/** Where a bar stands: its distances from the edges of the picture. It is as wide as its words, centred in between. */
export type BarPlace = { top: number; left: number; right: number };

/** At the top of what nothing lies over. */
export const barPlace = ({ top, left, right }: Covered, gap: number): BarPlace => ({
  top: top + gap,
  left: left + gap,
  right: right + gap,
});

type Box = { left: number; right: number; top: number; height: number };

/** In the row of the two bars at the top, centred between them; null where they leave too little room for it. */
export function rowPlace(
  before: Box,
  after: Box,
  { width, height }: { width: number; height: number },
  picture: number,
  gap: number,
): BarPlace | null {
  const left = before.right + gap,
    right = picture - after.left + gap;
  return picture - left - right < width ? null : { top: before.top + (before.height - height) / 2, left, right };
}
