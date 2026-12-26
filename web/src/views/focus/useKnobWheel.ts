import { useEffect, useRef, type RefObject } from 'react';
import type { Workbench } from '../../workbench/api';
import { wheelTravel } from '../wheelTravel';

/** So much wheel is one notch; a mouse wheel's click is at least this much. */
const NOTCH_PX = 80;

/** The wheel turns the chosen knob while the pointer is on it. Anywhere else it moves the camera as ever. */
export function useKnobWheel(workbench: Workbench, sheet: RefObject<HTMLElement | null>) {
  const latest = useRef(workbench);
  latest.current = workbench;
  useEffect(() => {
    let turned = 0;
    const onWheel = (event: WheelEvent) => {
      const { pointed, part, focusedId, turning } = latest.current,
        target = pointed()?.target;
      // Each view has its sheet. Over something else that lies on the picture, the wheel is its own.
      const over = event.target as Element;
      if (!sheet.current!.parentElement!.contains(over) || !over.closest('canvas, .rack2d-viewport')) return;
      if (target?.on !== 'control' || part?.kind !== 'control' || target.id !== part.id) return;
      if (target.instanceId !== focusedId || part.instanceId !== focusedId) return;
      event.preventDefault();
      event.stopPropagation();
      const { x, y } = wheelTravel(event, 40);
      turned -= Math.abs(y) > Math.abs(x) ? y : -x;
      const notches = Math.trunc(turned / NOTCH_PX);
      if (!notches) return;
      turned -= notches * NOTCH_PX;
      turning.nudge(focusedId, part.id, notches);
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, []);
}
