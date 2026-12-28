import { framesOf } from '../beats.ts';
import { FIRST_ALONE } from '../rack/desk.ts';
import type { CameraKey, Place, Shot } from '../shot.ts';
import { inNearRoom, NEAR } from './room.ts';
import { STEADY } from './views.ts';

/** The steady view, nearer: the desk's mark for another rack lies out of it, and a line of words fits below. */
const VIEW = { ...STEADY, shift: [-40, -66], pitch: 0.74, seen: 345 } satisfies Omit<CameraKey, 'at'>;

/**
 * On the rope from the Ballista to the Mimeophon, clear of both its jacks, so that no tip comes up; and, in the menu
 * that opens, the word the app offers and the pink among its colours.
 */
const ROPE: Place = { x: 0.635, y: 0.155 },
  HITS: Place = { x: 0.163, y: 0.527 },
  PINK: Place = { x: 0.252, y: 0.45 };

/**
 * That cable is left without the hits' tag, and in the green no other has: taken off and coloured by the app's own keys.
 */
const untagging: NonNullable<Shot['setup']> = async driver => {
  await driver.look({ at: 0, ...VIEW });
  await driver.rest(1000);
  await driver.press({ x: ROPE.x * driver.size.width, y: ROPE.y * driver.size.height });
  for (const key of ['s', 'Backspace', 'Escape', '1', 'Escape']) {
    await driver.key(key);
    await driver.rest(300);
  }
  await driver.move({ x: 0, y: 0 });
  await driver.rest(1000);
};

/** The beat of the shot the cut begins on; two beats of slack lie before it and after its four. */
const CUT = 2;
const beat = (of: number) => framesOf(CUT + of);

/**
 * A cable's menu is opened, the cable tagged with the offered word and given that voice's colour, a beat to each.
 */
export default {
  name: 'tag',
  seed: 0x4ef8ee4d,
  format: NEAR,
  frames: beat(6),
  desk: FIRST_ALONE,
  // The app's own setting for a larger interface: the menu and the words in it can be read.
  settings: { interfaceSize: 'largest' },
  setup: untagging,
  camera: [{ at: 0, ...VIEW }],
  gestures: [
    { does: 'jump', at: 6, to: { x: 0.62, y: 0.86 } },
    // Only just there when the button goes down, so that the rope's own label is not read before its menu.
    { does: 'reach', arrive: beat(0) - 4, to: ROPE },
    { does: 'click', at: beat(0), held: 3 },
    { does: 'reach', arrive: beat(1) - 8, to: HITS, width: 40 },
    { does: 'click', at: beat(1) },
    { does: 'reach', arrive: beat(2) - 8, to: PINK, width: 30 },
    { does: 'click', at: beat(2) },
    { does: 'reach', arrive: beat(3), to: { x: 0.95, y: 0.9 } },
  ],
  cables: 14,
  extras: inNearRoom('desk'),
} satisfies Shot;
