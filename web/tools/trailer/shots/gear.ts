import { framesOf } from '../beats.ts';
import { FULL_DESK } from '../rack/desk.ts';
import type { CameraKey, Shot } from '../shot.ts';
import { inRoom } from './room.ts';

const PLUGGED = framesOf(2);

/** The drum machine seen from high enough that the desk before the racks can be read. */
const VIEW = { look: [500, 80, 560], shift: [-40, 20], yaw: -0.6, pitch: 0.42 } satisfies Omit<
  CameraKey,
  'at' | 'seen'
>;

const without = FULL_DESK.cables!.filter(cable => cable.to !== 'tr-1000.triggerIn');

/** The drum machine stands from the first frame; its clock cable is a time-lapse step between two states of the desk. */
export default {
  name: 'gear',
  frames: framesOf(5),
  desk: { ...FULL_DESK, cables: without },
  steps: [{ at: PLUGGED, desk: FULL_DESK }],
  pointer: false,
  camera: [
    { at: 0, ...VIEW, seen: 705 },
    { at: 5, ...VIEW, seen: 670 },
  ],
  gestures: [
    // A key that does nothing, so that the step has its sound.
    {
      does: 'key',
      at: PLUGGED - 1,
      key: 'Shift',
      means: 'plug',
      unheard: true,
      lands: { at: PLUGGED, on: { x: 0.56, y: 0.5 } },
    },
  ],
  patched: [['pam.out5', 'tr-1000.triggerIn']],
  extras: inRoom('desk'),
} satisfies Shot;
