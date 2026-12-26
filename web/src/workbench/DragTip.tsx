import { useCallback, useEffect, useState } from 'react';
import { usePreference } from '../client/preferences';

const TIMES_EVER = 3,
  SHOWN_MS = 4500;
type Place = { x: number; y: number };

/** Says once at the pointer how something is moved, when someone drags at it and only the view follows. */
export function useDragTip(wanted: boolean) {
  const [seen, setSeen] = usePreference('dragTipsSeen', 0),
    [place, setPlace] = useState<Place | null>(null);
  const show = useCallback(
    (at: Place) => {
      if (wanted && seen < TIMES_EVER) {
        setSeen(seen + 1);
        setPlace(at);
      }
    },
    [wanted, seen, setSeen],
  );
  useEffect(() => {
    if (!place) return;
    if (!wanted) {
      setPlace(null);
      return;
    }
    const timer = window.setTimeout(() => setPlace(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [place, wanted]);
  return {
    show,
    tip: place && (
      <p className="drag-tip k-solid k-ui" role="status" style={{ left: place.x, top: place.y }}>
        To move it: click, then drag the grip
      </p>
    ),
  };
}
