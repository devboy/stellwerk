import type { Page } from 'playwright-core';
import type { Hand, Press } from './timeline.ts';

/** Gives a page the hand's frame as real input, as if it came from a mouse and a keyboard. */
export async function sendHand(page: Page, hand: Hand, time: number, presses: readonly Press[]) {
  const at = hand.mouse(time);
  if (at) await page.mouse.move(at.x, at.y);
  for (const press of presses)
    if (press.does === 'key') await page.keyboard.press(press.key);
    else if (press.does === 'down') await page.mouse.down();
    else await page.mouse.up();
}
