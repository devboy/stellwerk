import { useLayoutEffect, useState, type RefObject } from 'react';
import { pixels } from '../design/pixels';
import { rowPlace } from './barPlace';
import { followCovered } from './covered';

/**
 * Keeps a bar in the row of the bars at the top, which the views leave free anyway. Where it doesn't fit there it is
 * hidden, and the element answering to `fallback` is returned for its words to go into.
 */
export function useRowPlace(bar: RefObject<HTMLElement | null>, fallback: string): Element | null {
  const [folded, setFolded] = useState<Element | null>(null);
  useLayoutEffect(() => {
    const element = bar.current!,
      picture = element.parentElement!;
    const look = () => {
      const before = picture.querySelector('.top-left'),
        after = picture.querySelector('.top-right'),
        place =
          before &&
          after &&
          rowPlace(
            before.getBoundingClientRect(),
            after.getBoundingClientRect(),
            element.getBoundingClientRect(),
            picture.clientWidth,
            pixels(element, '--gap-3'),
          );
      if (place)
        Object.assign(element.style, { top: `${place.top}px`, left: `${place.left}px`, right: `${place.right}px` });
      element.style.visibility = place ? '' : 'hidden';
      setFolded(place ? null : picture.querySelector(fallback));
    };
    return followCovered(look, picture);
  }, []);
  return folded;
}
