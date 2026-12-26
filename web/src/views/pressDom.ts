import type { PointerSample, PressMachine, PressSurface } from './pressMachine.ts';

type Sampled = Pick<
  PointerEvent,
  'pointerId' | 'clientX' | 'clientY' | 'timeStamp' | 'button' | 'buttons' | 'shiftKey' | 'isPrimary'
>;

export const sampleOf = ({
  pointerId,
  clientX,
  clientY,
  timeStamp,
  button,
  buttons,
  shiftKey,
  isPrimary,
}: Sampled): PointerSample => ({
  x: clientX,
  y: clientY,
  pointerId,
  time: timeStamp,
  button,
  buttons,
  shiftKey,
  isPrimary,
});

/** The pointer capture of the element that a press happens on. */
export const capturing = (element: () => Element | null): Pick<PressSurface, 'capture' | 'release'> => ({
  capture: pointerId => element()!.setPointerCapture(pointerId),
  release: pointerId => {
    const captured = element();
    if (captured?.hasPointerCapture(pointerId)) captured.releasePointerCapture(pointerId);
  },
});

/** What reaches a press from beyond its view: Escape, the window losing the focus, a button let go over something else. */
export function listenBeyondView(press: PressMachine, listening: () => boolean = () => true): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !listening() || !press.escape()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const onBlur = () => press.windowLeft();
  const onPointerUp = (event: PointerEvent) => press.releasedElsewhere(event.pointerId);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pointerup', onPointerUp);
  return () => {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('pointerup', onPointerUp);
  };
}
