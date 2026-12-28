/** How the camera is worked with a mouse or trackpad, in words, per view. */
import type { View } from './api';

/**
 * What the views do: in 3D the wheel goes closer (rack3d/pointerInput); in 2D it moves the rack, and only a pinch or a
 * turn with `mod` goes closer (rack2d/wheelMotion).
 */
const CAMERA: Record<View, (mod: string) => string> = {
  '3D': () => 'Drag to look around · scroll to come closer',
  '2D': mod => `Drag or scroll to move · pinch or ${mod}-scroll to come closer`,
};

/** What the flat view is told once, where the control for it stands too. */
export const zoomWords = (mod: string) => `Pinch or ${mod}-scroll to zoom`;

/** The first thing a newcomer is told. `mod` is what the keyboard calls the key that is held. */
export const lookWords = (view: View, mod: string) => `${CAMERA[view](mod)} · click a module`;
