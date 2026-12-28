import type { Page } from 'playwright-core';
import { jackKey } from './app.ts';
import type { JackName } from '../shot.ts';

/** A plug is home once its cable end stays this near to where it ends up. */
const HOME_MM = 0.3;

type Point3 = readonly number[];

const apart = (a: Point3, b: Point3) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const nearest = <T>(all: readonly T[], at: (one: T) => Point3, to: Point3) =>
  all.reduce<T | null>((best, one) => (!best || apart(at(one), to) < apart(at(best), to) ? one : best), null);

/** Watches the ends of all cables, to tell afterwards on which frame a plug was home. */
export function watchSeat(page: Page) {
  const frames: (readonly Point3[])[] = [];
  return {
    async look() {
      frames.push(
        await page.evaluate(() =>
          window
            .__stellwerkTest!.studio()
            .lines()
            .flatMap(({ ends }) => ends),
        ),
      );
    },
    /** The first frame from which the plug that ends up in this jack stays where it ends up. */
    async homeAt(jack: JackName) {
      const jacks = await page.evaluate(() => window.__stellwerkTest!.studio().jacks()),
        // A plug stands straight out of its jack, so the jack nearest to where its cable ends is the one it is in.
        ends = (frames.at(-1) ?? []).map(end => ({ end, in: nearest(jacks, ({ world }) => world, end)!.key })),
        final = ends.find(end => end.in === jackKey(jack))?.end;
      if (!final) throw new Error(`no plug ended up in ${jack}, but: ${JSON.stringify(ends)}`);
      return (
        frames.findLastIndex(ends => {
          const end = nearest(ends, one => one, final);
          return !end || apart(end, final) > HOME_MM;
        }) + 1
      );
    },
  };
}
