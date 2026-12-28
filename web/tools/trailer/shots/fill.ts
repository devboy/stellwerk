import { framesOf } from '../beats.ts';
import { FIRST_SYSTEM } from '../rack/systems.ts';
import type { Shot } from '../shot.ts';
import { BEFORE_THE_MOVE, buildDesk } from './desks.ts';
import { inRoom } from './room.ts';
import { STEADY } from './views.ts';

/** The modules in the order they are to land. */
const modules = FIRST_SYSTEM.rows.flatMap(row => row.flatMap(place => (typeof place === 'number' ? [] : [place[0]])));

/** Four at a pace to read them, one a beat, then the others in a run on half beats. */
const AT_A_BEAT = 4;
const landing = (index: number) => framesOf(index < AT_A_BEAT ? index : AT_A_BEAT + (index - AT_A_BEAT) / 2);

/**
 * The rack fills in rack order, in the steady view, Batumi landing where the next shot takes it from. All modules are
 * removed unseen, the last to land first, so that every undo puts the next one back where it belongs.
 */
export default {
  name: 'fill',
  frames: framesOf(9),
  desk: buildDesk({ rows: BEFORE_THE_MOVE }),
  pointer: false,
  // In 2D, where every module is surely under the click.
  async setup(driver) {
    await driver.key('v');
    await driver.rest(2500);
    for (const module of modules.toReversed()) {
      await driver.click(await driver.module(module));
      await driver.rest(100);
      await driver.key('Delete');
      await driver.rest(400);
    }
    await driver.key('Escape');
    // The pointer would hold up what lands under it.
    await driver.move({ x: 1270, y: 710 });
    await driver.key('v');
    await driver.rest(3000);
    // The app's first undo leaves what it brings back chosen and standing proud; that one is spent unseen.
    for (const key of ['Meta+z', 'Escape', 'Shift+Meta+z', 'Escape']) {
      await driver.key(key);
      await driver.rest(1500);
    }
  },
  camera: [{ at: 0, ...STEADY }],
  gestures: modules.map((_, index) => ({ does: 'key', at: landing(index), key: 'Meta+z', means: 'place' })),
  extras: inRoom('desk'),
} satisfies Shot;
