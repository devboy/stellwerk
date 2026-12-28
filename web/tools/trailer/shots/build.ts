import { framesOf } from '../beats.ts';
import { FULL_DESK } from '../rack/desk.ts';
import type { CameraKey, Shot } from '../shot.ts';

/** Jacks with their plugs in, each from its own side, and for how many beats: shorter and shorter, all on one rack. */
const CLOSE_UPS: readonly (readonly [view: Omit<CameraKey, 'at'>, beats: number])[] = [
  [{ look: 'ballista.gate', shift: [0, 10], yaw: 0.4, pitch: 0.7, seen: 62 }, 4],
  [{ look: 'mimeo.inL', shift: [6, 10], yaw: -0.2, pitch: 0.42, seen: 74 }, 2],
  [{ look: 'vca.out4', shift: [-4, 14], yaw: -0.45, pitch: 0.62, seen: 80 }, 2],
  [{ look: 'beads.outL', shift: [4, 12], yaw: 0.45, pitch: 0.45, seen: 72 }, 1],
  [{ look: 'pam.out1', shift: [8, 12], yaw: -0.35, pitch: 0.5, seen: 70 }, 0.5],
  // The jack the drop throws the camera back from.
  [{ look: 'ripples.in1', shift: [0, 8], yaw: 0.1, pitch: 0.95, seen: 60 }, 0.5],
];
/** How much nearer the camera comes while it stays on one. */
const NEARER = 0.88;
/** Before the next: half a frame, so that no frame is on the way between two. */
const JUMP = 1 / 56;

const beforeOf = (index: number) => CLOSE_UPS.slice(0, index).reduce((sum, [, beats]) => sum + beats, 0);

export default {
  name: 'build',
  frames: framesOf(beforeOf(CLOSE_UPS.length)),
  desk: FULL_DESK,
  pointer: false,
  camera: CLOSE_UPS.flatMap(([view, beats], index) => {
    const at = beforeOf(index);
    return [
      { at, ...view },
      { at: at + beats - JUMP, ...view, seen: view.seen * NEARER },
    ];
  }),
  gestures: [],
} satisfies Shot;
