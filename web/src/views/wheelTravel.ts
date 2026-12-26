/** A notch of a mouse is three lines, which goes as far as it does in Chrome, 100 px. */
const LINE_PX = 100 / 3;
const PAGE_PX = 600;

/**
 * How far the wheel went, in pixels. Everybody who reads a wheel asks here: `deltaMode` comes first, since Firefox
 * answers a distance asked for before it in pixels of its own, half as far for each line.
 */
export function wheelTravel(event: Pick<WheelEvent, 'deltaMode' | 'deltaX' | 'deltaY'>) {
  const unit = event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? PAGE_PX : 1;
  return { x: event.deltaX * unit, y: event.deltaY * unit };
}
