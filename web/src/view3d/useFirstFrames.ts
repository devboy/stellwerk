import { useEffect, useRef } from 'react';

const FRAMES = 12,
  LONGEST_MS = 4000;

/** Tells once how long the first frames of the studio took, from when it is seen. */
export function useFirstFrames(seen: boolean, tell: (frameMs: readonly number[]) => void) {
  const told = useRef(false);
  useEffect(() => {
    if (!seen || told.current) return;
    const times: number[] = [];
    let last = 0,
      since = 0,
      request = requestAnimationFrame(function frame(now) {
        // A page in the background is drawn seldom, which says nothing about the machine.
        if (document.hidden) return;
        if (last) times.push(now - last);
        since ||= now;
        last = now;
        if (times.length < FRAMES && now - since < LONGEST_MS) request = requestAnimationFrame(frame);
        else {
          told.current = true;
          tell(times);
        }
      });
    return () => cancelAnimationFrame(request);
  }, [seen]);
}
