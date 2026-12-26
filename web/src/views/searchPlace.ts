import type { CSSProperties } from 'react';
import { following, interfaceScale } from '../design/scale.ts';

/** The list of a search: how far from the left edge, and how wide, as parts of the window and in pixels of the interface. */
const LIST = {
  left: 0.06,
  width: 480,
  most: 0.36,
  /** Narrower than this its field is cut off, also in a small or zoomed window. */ least: 380,
};

export const searchPlace = {
  '--list-left': `${LIST.left * 100}vw`,
  '--list-width': `min(${following(LIST.width)}, max(${LIST.most * 100}vw, ${following(LIST.least)}))`,
} as CSSProperties;

/** The part of a picture this wide that the list takes, from the left edge. */
export function roomForList(widthPx: number) {
  const width = Math.max(1, widthPx),
    design = interfaceScale() / width;
  return LIST.left + Math.min(LIST.width * design, Math.max(LIST.most, LIST.least * design));
}
