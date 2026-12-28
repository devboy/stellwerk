// What a take has to pass to be kept: the plug is home on its frame, the cables are where the shot says, and the app
// neither failed nor asked for a picture it must not show.
import type { Shot } from '../shot.ts';
import type { Stage } from './stage.ts';
import { checkPatched } from './patched.ts';
import { watchSeat } from './seat.ts';

export function takeChecks({ page, check }: Stage, { seats, cables, patched }: Shot) {
  const seat = seats && watchSeat(page);
  return {
    /** After every filmed frame. */
    async look() {
      await seat?.look();
    },
    /** After the last frame, while the app still stands. */
    async atEnd() {
      if (seat) {
        const home = await seat.homeAt(seats.jack);
        if (home !== seats.frame) throw new Error(`the plug is home on frame ${home}, not on ${seats.frame}`);
      }
      if (cables !== undefined) {
        const drawn = await page.evaluate(() => window.__stellwerkTest!.studio().lines().length);
        if (drawn !== cables) throw new Error(`${drawn} cables at the end, not ${cables}`);
      }
      if (patched) await checkPatched(page, patched);
    },
    /** After the app is closed, over all it did. */
    afterClose: check,
  };
}
