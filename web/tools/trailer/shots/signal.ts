import { framesOf } from '../beats.ts';
import { FIRST_ALONE } from '../rack/desk.ts';
import type { CameraKey, Shot } from '../shot.ts';
import { inNearRoom, NEAR } from './room.ts';
import { STEADY } from './views.ts';

/** The beat of the shot the cut begins on; two beats of slack lie before it and after its eight. */
const CUT = 2;
const beat = (of: number) => framesOf(CUT + of);

/**
 * The app's own view of the diagram, as much nearer as lets it fill the picture with the names under its modules. It
 * stays there while the signal is followed, where the app would frame each pair anew.
 */
const DIAGRAM = { look: [34, 180, 937], shift: [0, 164], yaw: 0.34, pitch: 0.07, seen: 620 } satisfies Omit<
  CameraKey,
  'at'
>;

/**
 * The room is held in the steady view while its words are read; then X opens the rack into the app's signal diagram,
 * and the arrow key follows the signal through it, a cable to a beat.
 */
export default {
  name: 'signal',
  format: NEAR,
  frames: beat(10),
  desk: FIRST_ALONE,
  pointer: false,
  settings: { interfaceSize: 'largest' },
  bars: 'but-names',
  camera: [
    { at: 0, ...STEADY },
    { at: CUT + 4, ...STEADY },
    { at: CUT + 6, ...DIAGRAM },
  ],
  gestures: [
    { does: 'key', at: beat(4), key: 'x', means: 'view' },
    ...[6, 7, 8, 9].map(of => ({ does: 'key' as const, at: beat(of), key: 'ArrowRight' })),
  ],
  extras: inNearRoom('desk'),
} satisfies Shot;
