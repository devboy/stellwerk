import { framesOf } from '../beats.ts';
import { minimumJerk } from '../hand/motion.ts';
import { FULL_DESK } from '../rack/desk.ts';
import type { CameraKey, Gesture, JackName, Place, Shot } from '../shot.ts';
import { CLOCK_COLOUR, PUSH_IN } from './cable.ts';

const FROM: JackName = 'pam.out4',
  TO: JackName = 'second/metropolix.clockIn';
const HOME = framesOf(3),
  CLICK = HOME - PUSH_IN,
  // Taken before the first picture: two plugs close together hold the cable between them in a knotted loop.
  TAKE = -40,
  RETURN_HOME = framesOf(4);
const UNSEEN = 60;

/** Both outputs and the gap between the racks, held still while the hand is in the picture. */
const ACROSS = { look: [120, 60, 200], shift: [0, 35], yaw: -0.34, pitch: 0.31, seen: 475 } satisfies Omit<
  CameraKey,
  'at'
>;
/** Far enough back for both ends of the audio return. */
const BOTH = { look: [270, 60, 215], shift: [0, 30], yaw: -0.22, pitch: 0.4, seen: 650 } satisfies Omit<
  CameraKey,
  'at'
>;

/**
 * The carry, high over the first rack's jacks and down onto the input, in parts of the picture as `ACROSS` has it: a
 * place beside one jack cannot say a way between two.
 */
const CARRY = [
  [0.12, 0.54],
  [0.125, 0.06],
  [0.8, 0.05],
  [0.825, 0.533],
] as const;
/** The last frames of the carry, on which the hand rests on the input. */
const RESTS = 5;

const along = (axis: 0 | 1, part: number) => {
  const left = 1 - part;
  return (
    left ** 3 * CARRY[0][axis] +
    3 * left ** 2 * part * CARRY[1][axis] +
    3 * left * part ** 2 * CARRY[2][axis] +
    part ** 3 * CARRY[3][axis]
  );
};
const CARRIED = CLICK - RESTS - TAKE;
/** One unbroken movement: reaches through a place on the way would stop there. */
const carry: Gesture[] = Array.from({ length: CARRIED }, (_, index) => {
  const part = minimumJerk((index + 1) / CARRIED),
    to: Place = index + 1 === CARRIED ? { jack: TO } : { x: along(0, part), y: along(1, part) };
  return { does: 'jump', at: TAKE + 1 + index, to };
});

/** The bare desk in front of the racks, where the app names nothing. */
const AWAY: Place = { x: 0.5, y: 0.95 };

export default {
  name: 'across',
  frames: framesOf(5),
  lead: UNSEEN,
  desk: { racks: FULL_DESK.racks },
  // The return comes as a step between two states of the desk.
  steps: [
    {
      at: RETURN_HOME,
      desk: { racks: FULL_DESK.racks, cables: FULL_DESK.cables!.filter(cable => cable.to === 'rack/vca.in2') },
    },
  ],
  camera: [
    { at: 0, ...ACROSS },
    { at: 3, ...ACROSS },
    { at: 4, ...BOTH },
    { at: 5, ...BOTH, seen: 660 },
  ],
  gestures: [
    { does: 'jump', at: -UNSEEN, to: { jack: FROM } },
    { does: 'key', at: TAKE, key: 'c', means: 'take' },
    { does: 'key', at: TAKE, key: CLOCK_COLOUR },
    ...carry,
    { does: 'click', at: CLICK, held: 2, means: 'plug', lands: { at: HOME, on: { jack: TO } } },
    // Lets go of the new cable, whose menu would otherwise stay over the rack.
    { does: 'key', at: CLICK + 1, key: 'Escape', unheard: true },
    // The menu of a cable between two racks can come up later than the first Escape.
    { does: 'key', at: CLICK + 4, key: 'Escape', unheard: true },
    // The mouse is off the jack at once, or the app names it over the seating plug.
    { does: 'leave', at: CLICK + 1 },
    { does: 'jump', at: CLICK + 1, to: AWAY },
    // A key that does nothing, so that the step has its sound.
    {
      does: 'key',
      at: RETURN_HOME - 1,
      key: 'Shift',
      means: 'plug',
      unheard: true,
      lands: { at: RETURN_HOME, on: { x: 0.33, y: 0.55 } },
    },
  ],
  seats: { jack: TO, frame: HOME },
  patched: [
    [FROM, TO],
    ['second/morphagene.outL', 'vca.in2'],
  ],
} satisfies Shot;
