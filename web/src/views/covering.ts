import type { RackTarget } from './rackGesture.ts';

/** Marks the element that stands for the cable holder over the picture. */
export const HOLDER = 'data-cable-holder';

/**
 * What lies over the picture where something is let go: the cable holder, or anything else that hides what is beneath.
 * Null where the picture itself is to be seen.
 */
export function coveredBy(picture: Element, { x, y }: { x: number; y: number }): RackTarget | null {
  const top = document.elementFromPoint(x, y);
  if (!top || picture.contains(top)) return null;
  return top.closest(`[${HOLDER}]`) ? { on: 'holder', color: '' } : { on: 'nothing' };
}
