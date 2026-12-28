import { framesOf } from '../beats.ts';
import { FULL_DESK } from '../rack/desk.ts';
import type { CameraKey, Shot } from '../shot.ts';
import { inRoom } from './room.ts';

const CLOSE_BY: Omit<CameraKey, 'at'> = { look: 'ripples.in1', shift: [0, 20], yaw: -0.3, pitch: 0.34, seen: 260 };
const BOTH: Omit<CameraKey, 'at'> = { look: [270, 50, 230], shift: [-8, 130], yaw: -0.34, pitch: 0.19, seen: 640 };

/** The camera is thrown back from a jack until both racks stand there, and goes on turning under the word. */
export default {
  name: 'drop',
  frames: framesOf(4),
  desk: { racks: FULL_DESK.racks },
  pointer: false,
  // The throw with a little blur, not smeared over the whole of each frame's time.
  shutter: 1 / 3,
  samples: 16,
  camera: [
    { at: 0, ...CLOSE_BY },
    { at: 0.55, ...BOTH },
    { at: 4, ...BOTH, yaw: -0.3, seen: 615 },
  ],
  gestures: [],
  extras: inRoom('wall'),
} satisfies Shot;
