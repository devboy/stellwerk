import { beatAt } from '../beats.ts';
import type { CameraKey, Gesture, JackName, Place, Shot } from '../shot.ts';
import { CLOCK_COLOUR, PUSH_IN } from './cable.ts';
import { UNPATCHED } from './desks.ts';

const FROM: JackName = 'pam.out1',
  TO: JackName = 'marbles.tClock';

/** The frames of the take on which things happen; the hand is filmed at its own pace up to the second click. */
const PRESS = 22;
export const SEAT = 79,
  HOME = SEAT + PUSH_IN;
const ARRIVES = PRESS - 7;
/** The carried plug is over its jack this long before the button, and the cable hangs still. */
const OVER = SEAT - 7;
/** The bare desk beside the rack, where the app names nothing. */
const AWAY: Place = { x: 0.02, y: 0.45 };

/** Wide enough for the loop the cable stands in as it leaves its jack. */
const VIEW = { yaw: 0.17, pitch: 0.57, shift: [-9, 42], seen: 126 } satisfies Partial<CameraKey>;

/** From the one jack over to the other, above the jacks between, in pixels of the page from the jack it is for. */
const ARC = { from: [-237, -51], bend: [-143, -180], to: [0, 0] } as const;
const eased = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const along = (gone: number, axis: 0 | 1) =>
  (1 - gone) ** 2 * ARC.from[axis] + 2 * (1 - gone) * gone * ARC.bend[axis] + gone ** 2 * ARC.to[axis];

const carry: Gesture[] = Array.from({ length: OVER - PRESS }, (_, index) => {
  const gone = eased((index + 1) / (OVER - PRESS));
  return { does: 'jump', at: PRESS + 1 + index, to: { jack: TO, beside: [along(gone, 0), along(gone, 1)] } };
});

/** By this frame of the take the seated cable rests. */
export const RESTS = 110;
const LENGTH = RESTS + 6;

/** One hand from the first jack to the plug seated in the second, the cable then settling. */
export default {
  name: 'plug',
  seed: 0x5cadff6f,
  // Every sample is kept: the film slows the take down.
  samples: 8,
  keep: 'all',
  frames: LENGTH,
  lead: 30,
  desk: UNPATCHED,
  camera: [
    { at: 0, look: TO, ...VIEW },
    { at: beatAt(HOME), look: TO, ...VIEW },
    { at: beatAt(LENGTH), look: TO, shift: [-14, 36], yaw: 0.06, pitch: 0.53, seen: 120 },
  ],
  gestures: [
    { does: 'jump', at: -24, to: { x: 0.08, y: 0.995 } },
    { does: 'reach', arrive: ARRIVES, to: { jack: FROM }, width: 200 },
    { does: 'key', at: PRESS, key: 'c', means: 'take' },
    { does: 'key', at: PRESS, key: CLOCK_COLOUR },
    ...carry,
    { does: 'click', at: SEAT, held: 2, means: 'plug', lands: { at: HOME, on: { jack: TO } } },
    // Lets go of the new cable, whose menu would otherwise stay over the rack.
    { does: 'key', at: SEAT + 1, key: 'Escape', unheard: true },
    // Unseen from here: the mouse is off the jack at once, or the app names it over the seating plug.
    { does: 'leave', at: SEAT + 1 },
    { does: 'jump', at: SEAT + 1, to: AWAY },
  ],
  seats: { jack: TO, frame: HOME },
  patched: [[FROM, TO]],
} satisfies Shot;
