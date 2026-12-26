/** How far the wheel went. `deltaMode` is read first, or Firefox turns a mouse's lines into too few pixels for a step. */
export function wheelTravel(event: Pick<WheelEvent, 'deltaMode' | 'deltaX' | 'deltaY'>, linePx: number) {
  const unit = event.deltaMode ? linePx : 1;
  return { x: event.deltaX * unit, y: event.deltaY * unit };
}
