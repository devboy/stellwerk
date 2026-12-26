/** Safari's own report of a pinch, with the scale since it began. */
type GestureEvent = UIEvent & { scale: number; clientX: number; clientY: number };

/**
 * The views read a pinch as most browsers report it, as a wheel turn with Ctrl. Safari on a Mac sends gesture events
 * instead, and zooms the whole page unless they are taken. Each one becomes that wheel turn here: a view that takes the
 * first one has the pinch, otherwise it stays the browser's. On a touch screen the views have the fingers themselves.
 */
export function pinchAsWheel(page: Window) {
  if (!('GestureEvent' in page) || page.navigator.maxTouchPoints) return;
  let scale = 1,
    taken = false;
  const onGesture = (event: Event) => {
    const begins = event.type === 'gesturestart';
    // Who reads the gestures themselves has had this one.
    if (event.defaultPrevented || !(begins || taken)) return;
    const gesture = event as GestureEvent;
    if (begins) scale = 1;
    const used = !gesture.target!.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        composed: true,
        ctrlKey: true,
        clientX: gesture.clientX,
        clientY: gesture.clientY,
        deltaY: -100 * Math.log(gesture.scale / scale),
      }),
    );
    scale = gesture.scale;
    if (begins) taken = used;
    if (taken) event.preventDefault();
  };
  for (const type of ['gesturestart', 'gesturechange', 'gestureend'])
    page.addEventListener(type, onGesture, { passive: false });
}
