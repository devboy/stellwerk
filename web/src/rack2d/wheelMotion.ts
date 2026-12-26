export type WheelInput = {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};
export type WheelMotion = { zoom: number } | { dx: number; dy: number };

const LINE_PX = 16;
const PAGE_PX = 600;
const ZOOM_PER_PX = 0.01;
/** One notch of a mouse wheel arrives as 100 px or more, a pinch in steps of a few. */
const MOST_ZOOM_PX = 24;

/** Browsers report a trackpad pinch as a wheel turn with Ctrl. Everything without Ctrl or Cmd pans. */
export function wheelMotion({ deltaX, deltaY, deltaMode, ctrlKey, metaKey, shiftKey }: WheelInput): WheelMotion {
  const unit = deltaMode === 1 ? LINE_PX : deltaMode === 2 ? PAGE_PX : 1;
  if (ctrlKey || metaKey)
    return { zoom: Math.exp(-Math.max(-MOST_ZOOM_PX, Math.min(MOST_ZOOM_PX, deltaY * unit)) * ZOOM_PER_PX) };
  const sideways = shiftKey && deltaX === 0;
  return { dx: -(sideways ? deltaY : deltaX) * unit, dy: sideways ? 0 : -deltaY * unit };
}
