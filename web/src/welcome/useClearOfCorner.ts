import { useLayoutEffect, useState, type RefObject } from 'react';
import { cornerThings } from '../views/covered';
import { besideCorner } from './besideCorner';

/** A custom property's length in pixels; the build writes them in rem. */
function pixels(element: Element, name: string): number {
  const value = getComputedStyle(element).getPropertyValue(name).trim();
  return (
    parseFloat(value) * (value.endsWith('rem') ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 1)
  );
}

/** Narrows the card where it would meet what stands in the corner. Returns whether it has to stand alone. */
export function useClearOfCorner(card: RefObject<HTMLElement | null>): boolean {
  const [alone, setAlone] = useState(false);
  useLayoutEffect(() => {
    const element = card.current!;
    const look = () => {
      element.style.maxWidth = '';
      const { offsetTop: top, offsetWidth: width, offsetHeight: height } = element;
      let stands = false;
      for (const corner of cornerThings()) {
        const found = besideCorner({
          page: element.parentElement!.clientWidth,
          card: { top, bottom: top + height, width },
          corner,
          gap: pixels(element, '--gap-3'),
          narrowest: pixels(element, '--narrowest'),
        });
        if (found.width) element.style.maxWidth = `${found.width}px`;
        stands ||= found.alone;
      }
      setAlone(stands);
    };
    look();
    // What stands in the corner comes and goes, and grows with the window.
    const changes = new MutationObserver(look),
      sizes = new ResizeObserver(look);
    changes.observe(document.body, { childList: true, subtree: true });
    sizes.observe(element.parentElement!);
    return () => {
      changes.disconnect();
      sizes.disconnect();
    };
  }, []);
  return alone;
}
