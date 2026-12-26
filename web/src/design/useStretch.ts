import { useCallback, useLayoutEffect, useState, type RefObject } from 'react';

/** How much more than what is seen is built, above and below, so that scrolling does not run ahead of it. */
const BEYOND_PX = 300;
/** What is taken for the height of the view before it is measured. */
const UNMEASURED_PX = 900;

/**
 * Of a long list only the lines near the view are built; the others are room of their height. `height` says how high a
 * line is, as far as that is known, and `list` is where the lines begin, inside what scrolls.
 */
export function useStretch(
  box: RefObject<HTMLElement | null>,
  list: RefObject<HTMLElement | null>,
  count: number,
  height: (line: number) => number,
) {
  const [view, setView] = useState({ top: 0, height: UNMEASURED_PX });
  /** Where the lines begin, from the top of what scrolls. */
  const start = () =>
    box.current && list.current
      ? list.current.getBoundingClientRect().top - box.current.getBoundingClientRect().top + box.current.scrollTop
      : 0;
  const look = useCallback(() => {
    const element = box.current;
    if (!element) return;
    const top = element.scrollTop - start(),
      seen = element.clientHeight;
    // While it is hidden it has no height, and nothing needs to change.
    if (seen)
      setView(before => (before.top === top && before.height === seen ? before : { top, height: seen }));
  }, [box, list]);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    look();
    const sized = new ResizeObserver(look);
    sized.observe(element);
    element.addEventListener('scroll', look, { passive: true });
    return () => {
      sized.disconnect();
      element.removeEventListener('scroll', look);
    };
  }, [look]);

  let from = 0,
    to = 0,
    before = 0,
    total = 0;
  for (let line = 0; line < count; line++) {
    const high = height(line);
    if (total + high < view.top - BEYOND_PX) {
      from = line + 1;
      before = total + high;
    }
    if (total <= view.top + view.height + BEYOND_PX) to = line + 1;
    total += high;
  }
  // A list that has just become shorter is seen from its start until the view has been told.
  if (from >= to) {
    from = 0;
    before = 0;
    to = Math.min(count, 20);
  }
  let built = before;
  for (let line = from; line < to; line++) built += height(line);

  return {
    from,
    to,
    before,
    after: Math.max(0, total - built),
    /** Scrolls just far enough that this line is in view. */
    reveal(line: number) {
      const element = box.current;
      if (!element || line < 0 || line >= count) return;
      let top = start();
      for (let above = 0; above < line; above++) top += height(above);
      const bottom = top + height(line);
      if (top < element.scrollTop) element.scrollTop = line ? top : 0;
      else if (bottom > element.scrollTop + element.clientHeight) element.scrollTop = bottom - element.clientHeight;
      look();
    },
  };
}
