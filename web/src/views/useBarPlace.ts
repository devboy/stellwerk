import { useLayoutEffect, type RefObject } from 'react';
import { pixels } from '../design/pixels';
import { barPlace } from './barPlace';
import { coveredEdges, followCovered } from './covered';

/** Keeps a bar over the picture clear of everything that says it covers some of it. */
export function useBarPlace(bar: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const element = bar.current!,
      picture = element.parentElement!;
    const look = () => {
      const { top, left, right } = barPlace(coveredEdges(picture, true), pixels(element, '--gap-3'));
      Object.assign(element.style, { top: `${top}px`, left: `${left}px`, right: `${right}px` });
    };
    return followCovered(look, picture);
  }, []);
}
