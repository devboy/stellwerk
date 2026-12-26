import { interfaceScale } from '../../design/scale.ts';

/** The column of words at the left of a module in focus, in pixels of the interface: as wide as this part of the picture, within limits. */
const WORDS = { min: 210, max: 300, part: 0.19, around: 52 };

/** The part of a picture this wide that belongs to words. */
export function roomForWords(widthPx: number): number {
  const width = Math.max(1, widthPx / interfaceScale());
  return (Math.min(WORDS.max, Math.max(WORDS.min, width * WORDS.part)) + WORDS.around) / width;
}
