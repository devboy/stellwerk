import { wheelTravel } from '../views/wheelTravel.ts';

export type WheelInput = {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};
export type WheelMotion = { zoom: number } | { dx: number; dy: number };

const ZOOM_PER_PX = 0.01;
/** One notch of a mouse wheel arrives as 100 px or more, a pinch in steps of a few. */
const MOST_ZOOM_PX = 24;

/** Browsers report a trackpad pinch as a wheel turn with Ctrl. Everything without Ctrl or Cmd pans. */
export function wheelMotion(input: WheelInput): WheelMotion {
  const { x, y } = wheelTravel(input),
    { ctrlKey, metaKey, shiftKey } = input;
  if (ctrlKey || metaKey) return { zoom: Math.exp(-Math.max(-MOST_ZOOM_PX, Math.min(MOST_ZOOM_PX, y)) * ZOOM_PER_PX) };
  const sideways = shiftKey && x === 0;
  return { dx: -(sideways ? y : x), dy: sideways ? 0 : -y };
}
