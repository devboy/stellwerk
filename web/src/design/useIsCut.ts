import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';

/** Whether the words of this element are too long for it and end in an ellipsis. */
export function useIsCut(words: RefObject<HTMLElement | null>): boolean {
  const [cut, setCut] = useState(false);
  const measure = () => setCut(!!words.current && words.current.scrollWidth > words.current.clientWidth);
  useLayoutEffect(measure);
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(words.current!);
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, []);
  return cut;
}
