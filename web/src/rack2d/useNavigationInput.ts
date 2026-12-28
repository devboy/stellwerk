import { useEffect, type RefObject } from 'react';
import type { Point } from './camera';
import type { RackCamera } from './useRackCamera';
import { wheelMotion } from './wheelMotion';

/** Safari reports a pinch as its own gesture events, with the scale since the gesture began. */
type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };

export const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest('input:not([type=checkbox], [type=radio], [type=range]), textarea, select, [contenteditable]');

/** Wheel, pinch and keys move the camera, and never the page. Returns nothing: it acts on the camera directly. */
export function useNavigationInput(
  root: RefObject<HTMLElement | null>,
  canvas: RefObject<HTMLElement | null>,
  camera: RackCamera,
  spaceHeld: RefObject<boolean>,
  /** Whether two fingers have the picture: their pinch is read from the fingers themselves then. */
  pinching: () => boolean,
) {
  useEffect(() => {
    const element = root.current!;
    // Wheel events round the position down to whole pixels, pointer events do not. Zoomed in far, the rest would show.
    let pointer = { x: 0, y: 0 };
    const onPointer = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
    };
    const precise = (exact: number, rounded: number) => (Math.abs(exact - rounded) < 1 ? exact : rounded);
    const at = (event: { clientX: number; clientY: number }): Point => {
      const box = canvas.current!.getBoundingClientRect();
      return { x: precise(pointer.x, event.clientX) - box.left, y: precise(pointer.y, event.clientY) - box.top };
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const motion = wheelMotion(event);
      if ('zoom' in motion) camera.store.zoomAt(at(event), motion.zoom);
      else camera.store.panBy(motion.dx, motion.dy);
    };
    let pinched = 1;
    const onGesture = (event: Event) => {
      event.preventDefault();
      const gesture = event as GestureEvent;
      // Safari on a phone says both; counted twice, a pinch would run away.
      if (event.type === 'gesturechange' && !pinching()) camera.store.zoomAt(at(gesture), gesture.scale / pinched);
      pinched = event.type === 'gestureend' ? 1 : gesture.scale;
    };
    // Not passive: the page must neither zoom, scroll nor go back under the rack.
    element.addEventListener('pointermove', onPointer, { passive: true });
    element.addEventListener('wheel', onWheel, { passive: false });
    const gestures = ['gesturestart', 'gesturechange', 'gestureend'];
    for (const type of gestures) element.addEventListener(type, onGesture, { passive: false });
    return () => {
      element.removeEventListener('pointermove', onPointer);
      element.removeEventListener('wheel', onWheel);
      for (const type of gestures) element.removeEventListener(type, onGesture);
    };
  }, [camera.store]);

  useEffect(() => {
    const element = root.current!;
    const setSpace = (held: boolean) => {
      spaceHeld.current = held;
      element.toggleAttribute('data-space', held);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.altKey || element.closest('[inert]')) return;
      if (event.code === 'Space' && !event.metaKey && !event.ctrlKey) {
        // Over the rack, Space grabs the canvas instead of pressing the toolbar button that still has the focus.
        const onPart =
          event.target instanceof Element &&
          element.contains(event.target) &&
          event.target.closest('[data-instance-id]');
        if (onPart || !element.matches(':hover')) return;
        event.preventDefault();
        setSpace(true);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpace(false);
    };
    const release = () => setSpace(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
    };
  });
}
