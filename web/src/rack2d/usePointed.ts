import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Point } from './camera';
import type { CameraStore } from './cameraStore';
import { PICKED_NOTHING, type Picked } from './picking';

type Options = {
  canvas: RefObject<HTMLElement | null>;
  store: CameraStore;
  pick(event: { clientX: number; clientY: number }): Picked;
  /** Something is being dragged, or a menu has the pointer, so nothing is pointed at. */ busy: boolean;
};

/** Follows what the pointer or the keyboard focus is on, and marks its element with `data-pointed`. */
export function usePointed({ canvas, store, pick, busy }: Options) {
  const [pointed, setPointed] = useState<Picked>(PICKED_NOTHING);
  /** The pointer on the canvas, or its last place there. */
  const pointer = useRef<Point>({ x: 0, y: 0 });
  const inside = useRef(false);
  const latest = useRef(pick);
  latest.current = pick;
  const occupied = useRef(busy);
  occupied.current = busy;
  const lookAgain = useRef(() => {});
  const show = useCallback(
    (next: Picked) => setPointed(current => (current.element === next.element ? current : next)),
    [],
  );

  useEffect(() => {
    const element = canvas.current!;
    const look = () => {
      // Asking the page what lies under the pointer is costly, and nothing is marked while something is dragged.
      if (!inside.current || occupied.current) return;
      const box = element.getBoundingClientRect();
      show(latest.current({ clientX: pointer.current.x + box.left, clientY: pointer.current.y + box.top }));
    };
    const follow = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      pointer.current = { x: event.clientX - box.left, y: event.clientY - box.top };
      inside.current = event.type !== 'pointerleave';
      if (inside.current) look();
      else show(PICKED_NOTHING);
    };
    const types = ['pointermove', 'pointerdown', 'pointerleave'] as const;
    for (const type of types) element.addEventListener(type, follow, { passive: true });
    // The rack may have moved away under a pointer that stands still.
    const stop = store.onSettle(look);
    lookAgain.current = look;
    return () => {
      for (const type of types) element.removeEventListener(type, follow);
      stop();
    };
  }, [canvas, store, show]);
  useEffect(() => {
    if (!busy) lookAgain.current();
  }, [busy]);

  const element = busy ? null : pointed.element;
  useLayoutEffect(() => {
    element?.setAttribute('data-pointed', '');
    return () => element?.removeAttribute('data-pointed');
  }, [element]);
  return { pointed: busy ? PICKED_NOTHING : pointed, pointer, show };
}
