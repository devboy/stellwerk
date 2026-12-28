import { framesOf } from '../beats.ts';
import type { Control } from '../capture/app.ts';
import type { Driver } from '../capture/driver.ts';
import type { Shot } from '../shot.ts';
import { buildDesk } from './desks.ts';

const PICK = framesOf(1),
  END = framesOf(2);
/** The sheet's own buttons, as parts of the picture, with the sheet scrolled down to its sizes. */
const SKIFF_CARD = { x: 0.282, y: 0.681 },
  CONFIRM = { x: 0.294, y: 0.858 };

/**
 * Opens the sheet of a new desk with the skiff's sizes set to two rows of 84 HP, and Doepfer chosen again, so that
 * picking the skiff shows them.
 */
async function openNewDesk(driver: Driver) {
  const choose = async (control: Control) => {
    await driver.choose(control);
    await driver.rest(800);
  };
  await choose('menu');
  await choose('new desk');
  await driver.move({ x: 150, y: 300 });
  await driver.wheel(0, 400);
  await driver.rest(800);
  await choose('skiff');
  await choose('84 HP');
  await choose('one row more');
  await choose('Doepfer');
  await driver.rest(1500);
}

/** The sheet of a new desk: the skiff is picked, and the confirming button goes down as the shot ends. */
export default {
  name: 'pick',
  seed: 0x4a357e0c,
  frames: END,
  desk: buildDesk({ hp: 104, rows: [[]] }),
  bars: true,
  setup: openNewDesk,
  gestures: [
    { does: 'jump', at: PICK - 18, to: { x: 0.34, y: 0.76 } },
    { does: 'reach', arrive: PICK - 6, to: SKIFF_CARD, width: 160 },
    { does: 'click', at: PICK },
    { does: 'reach', arrive: END - 6, to: CONFIRM, width: 140 },
    // Down on the cut; the sheet is still there on the last frame.
    { does: 'click', at: END - 1, held: 1 },
  ],
} satisfies Shot;
