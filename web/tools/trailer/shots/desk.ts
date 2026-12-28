import { framesOf } from '../beats.ts';
import { FULL_DESK } from '../rack/desk.ts';
import type { Shot } from '../shot.ts';
import { inRoom } from './room.ts';

/** The whole desk from high up, with the words lying in front of all that stands on it. */
export default {
  name: 'desk',
  frames: framesOf(4),
  desk: FULL_DESK,
  camera: [
    { at: -1, look: [330, 0, 400], yaw: -0.42, pitch: 0.55, seen: 800, shift: [0, 30] },
    { at: 3.5, look: [330, 0, 400], yaw: -0.3, pitch: 0.55, seen: 780, shift: [0, 30] },
  ],
  gestures: [],
  extras: inRoom('desk'),
} satisfies Shot;
