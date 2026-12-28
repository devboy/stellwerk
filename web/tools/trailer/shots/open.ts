import { beatAt, framesOf } from '../beats.ts';
import { poseFor } from '../capture/camera.ts';
import type { CameraKey, Shot } from '../shot.ts';
import { BEFORE_TAG } from './desks.ts';
import { inRoom } from './room.ts';
import { STEADY } from './views.ts';

/** Far enough for the wall, its posters and the lamps, and higher than where the move ends. */
const ROOM = { yaw: 0.14, pitch: 0.31, seen: 1150 };
/** Where the move rests: the building shots' view with the rack a little higher, over a large line of words. */
const LANDING = { ...STEADY, shift: [-70, -84], yaw: 0.06 } satisfies Omit<CameraKey, 'at'>;

/** Slow away, slower still into the landing: one peak and no overshoot. */
const eased = (part: number) => 1 - (1 - part) ** 3 * (1 + 3 * part);
const mix = (a: number, b: number, part: number) => a + (b - a) * part;

/** Where a crane holds the lens: how far round, how steeply down, how far from what it looks at. */
type Hold = { yaw: number; pitch: number; seen: number };

/**
 * One move from `from` into the view `to`, looking at the same point all the way. Distance and height each shrink by
 * even parts of one curve, so that they and the tilt between them only ever go one way.
 */
function crane(from: Hold, to: typeof LANDING, lands: number): readonly CameraKey[] {
  const { target } = poseFor({ at: 0, ...to }, to.look),
    height = ({ pitch, seen }: Hold) => seen * Math.sin(pitch);
  return Array.from({ length: lands + 1 }, (_, frame) => {
    const part = eased(frame / lands),
      seen = from.seen * (to.seen / from.seen) ** part;
    return {
      at: beatAt(frame),
      look: target,
      yaw: mix(from.yaw, to.yaw, part),
      pitch: Math.asin((height(from) * (height(to) / height(from)) ** part) / seen),
      seen,
    };
  });
}

/** From the room down to the rack in one slow move that lands on a beat and stays. */
export default {
  name: 'open',
  frames: framesOf(6),
  desk: BEFORE_TAG,
  pointer: false,
  camera: crane(ROOM, LANDING, framesOf(4)),
  gestures: [],
  extras: inRoom('desk'),
} satisfies Shot;
