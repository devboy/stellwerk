/**
 * The + of the flat view, on every desk: right of all that is drawn, a fixed way on the screen, so that it is over
 * nothing however small the desk is seen.
 */
import { scaled } from '../design/scale.ts';
import type { Bounds, Point } from './camera.ts';

/** `beside` is set where something stands, which it keeps clear of; on a bare desk it stands where it is. */
export type Plus = Point & { beside: boolean };

/** What a view of the whole keeps free on the right for it. */
export const PLUS_ROOM_PX = 52;
/** From the edge of what is drawn to its middle: half of it and the gap before it. */
const ASIDE_PX = 26;

export const besideAll = ({ x, y, width, height }: Bounds): Plus => ({ x: x + width, y: y + height / 2, beside: true });

/** How far right of its place on the picture its middle stands on the screen. */
export const plusAside = ({ beside }: Plus) => (beside ? scaled(ASIDE_PX) : 0);
