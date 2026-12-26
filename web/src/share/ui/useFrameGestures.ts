import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { wheelTravel } from '../../views/wheelTravel.ts';
import type { Place } from '../darkroom/darkroom.ts';
import type { Hand } from './Viewfinder.tsx';

const CLICK_PX = 4,
  WHEEL = 0.0014;

/** What a pointer and its wheel do in the frame: a click, a drag that turns or moves the camera, and coming closer. */
export function useFrameGestures(
  frame: RefObject<HTMLDivElement | null>,
  place: RefObject<Place | null>,
  hand: Hand,
  busy: boolean,
) {
  const latest = useRef({ hand, busy });
  latest.current = { hand, busy };
  const press = useRef<{ x: number; y: number; far: boolean; pans: boolean } | null>(null);
  useEffect(() => {
    const element = frame.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (latest.current.busy) return;
      latest.current.hand.wheel?.(wheelTravel(event).y * (event.ctrlKey ? WHEEL * 6 : WHEEL));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  const move = (event: PointerEvent) => {
    const from = press.current;
    if (!from || busy) return;
    const dx = event.clientX - from.x,
      dy = event.clientY - from.y;
    if (!from.far && Math.hypot(dx, dy) < CLICK_PX) return;
    Object.assign(from, { x: event.clientX, y: event.clientY, far: true });
    hand.drag?.(dx, dy, from.pans, place.current!);
  };
  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      event.currentTarget.setPointerCapture(event.pointerId);
      press.current = { x: event.clientX, y: event.clientY, far: false, pans: event.shiftKey || event.button !== 0 };
    },
    onPointerMove: move,
    onPointerCancel() {
      press.current = null;
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      const from = press.current;
      press.current = null;
      if (!from || from.far || from.pans || busy) return;
      const box = event.currentTarget.getBoundingClientRect();
      hand.click(event.clientX - box.left, event.clientY - box.top, box);
    },
  };
}
