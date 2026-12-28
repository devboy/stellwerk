import { useEffect, useRef } from 'react';
import { beginPress } from '../views/rackGesture';

/** Calls `looked` once someone drags or scrolls in the rack. */
export function useLookingAround(wanted: boolean, looked: () => void) {
  const latest = useRef(looked);
  latest.current = looked;
  useEffect(() => {
    if (!wanted) return;
    let press: ReturnType<typeof beginPress> | null = null;
    const onRack = (event: Event) => event.target instanceof Element && !!event.target.closest('.rack-surface');
    const down = (event: PointerEvent) => {
      press = onRack(event) ? beginPress({ x: event.clientX, y: event.clientY }, event.timeStamp) : null;
    };
    const move = (event: PointerEvent) => {
      if (event.buttons && press?.move({ x: event.clientX, y: event.clientY })) latest.current();
    };
    const wheel = (event: WheelEvent) => {
      if (onRack(event)) latest.current();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('wheel', wheel, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('wheel', wheel, true);
    };
  }, [wanted]);
}
