import type { CameraKey } from '../shot.ts';

/**
 * The one near and steep view of the building shots, held still: the rack fills it, its faces read, and the desk before
 * it is free for a line of words.
 */
export const STEADY = { look: [5, 71, 150], shift: [-61, -74], yaw: 0, pitch: 0.8, seen: 390 } satisfies Omit<
  CameraKey,
  'at'
>;
