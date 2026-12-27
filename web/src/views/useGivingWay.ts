import { useLayoutEffect, type RefObject } from 'react';
import { coveredEdges, followCovered } from './covered';
import { coveredFromRight } from './coveredFromRight';

/**
 * Hides something that may be left out for as long as a panel would lie over it, or over the rim its bar keeps around
 * it.
 */
export function useGivingWay(shown: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = shown.current!,
      page = document.documentElement;
    return followCovered(
      () => {
        // Where it would be is only known while it is there.
        element.hidden = false;
        const rim = parseFloat(getComputedStyle(element.parentElement!).paddingRight);
        element.hidden = coveredFromRight(
          coveredEdges(page),
          page.clientWidth,
          element.getBoundingClientRect().right + rim,
        );
      },
      page,
      element.parentElement!,
    );
  }, []);
}
