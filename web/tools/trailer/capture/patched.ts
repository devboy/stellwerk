import type { Page } from 'playwright-core';
import { jackKey } from './app.ts';
import type { Shot } from '../shot.ts';

/** Refuses the take unless a cable is drawn between each pair of jacks. */
export async function checkPatched(page: Page, pairs: NonNullable<Shot['patched']>) {
  // A plug stands straight out of its jack, so the jack nearest to where a cable ends is the one it is in.
  const cables = await page.evaluate(() => {
    const studio = window.__stellwerkTest!.studio(),
      jacks = studio.jacks();
    const inJack = ([x, y, z]: readonly number[]) => {
      let nearest = { key: '', apart: Infinity };
      for (const { key, world } of jacks) {
        const apart = Math.hypot(world[0]! - x!, world[1]! - y!, world[2]! - z!);
        if (apart < nearest.apart) nearest = { key, apart };
      }
      return nearest.key;
    };
    // The line of a cable still in the hand has no id: it is not patched yet.
    return studio
      .lines()
      .filter(({ id }) => id !== null)
      .map(({ ends }) => ends.map(inJack));
  });
  for (const [from, to] of pairs) {
    const wanted = [jackKey(from), jackKey(to)];
    if (cables.some(ends => wanted.every(key => ends.includes(key)))) continue;
    const readable = (key: string) => key.replace('\u0000', '.'),
      there = cables.filter(ends => wanted.some(key => ends.includes(key))).map(ends => ends.map(readable).join(' - '));
    throw new Error(`no cable from ${from} to ${to}; at those jacks: ${there.join(', ') || 'none'}`);
  }
}
