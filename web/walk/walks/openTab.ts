import { cp, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Visitor } from '../visitor.ts';
import type { Walk } from '../walk.ts';

const menu =
  (item: RegExp) =>
  async ({ page }: Visitor) => {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
const key =
  (press: string) =>
  ({ page }: Visitor) =>
    page.keyboard.press(press);

/** What loads a part of the page only once it is wanted, and what is there then. */
const LATER = [
  { what: 'a new desk', ask: menu(/New desk/), there: 'Start the new desk' },
  { what: 'opening a file', ask: menu(/^Open/), there: 'Choose a file' },
  { what: 'the choice of gear', ask: key('Shift+A'), there: 'New rack…' },
  { what: 'the signal flow', ask: key('x'), there: 'Follow the signal' },
];

/** A page left open while a new version goes online keeps working, or says what happened. */
export const openTab: Walk = {
  about: 'A page left open over an update',
  async walk({ visit, check, serve, folderOf, out }) {
    // As `keepPreviousAssets` leaves it: the files of the page before stay beside the new ones for one release.
    const beside = join(out, 'site');
    await cp(folderOf('now'), beside, { recursive: true });
    const own = new Set(await readdir(join(beside, 'assets')));
    for (const file of await readdir(join(folderOf('before'), 'assets')))
      if (!own.has(file)) await cp(join(folderOf('before'), 'assets', file), join(beside, 'assets', file));

    for (const kept of [true, false])
      for (const { what, ask, there } of LATER) {
        serve('before');
        const visitor = await visit(
          kept ? {} : { expects: /404|request failed|Failed to (load|fetch)|dynamically imported/ },
        );
        serve(kept ? beside : 'now');
        await ask(visitor);
        const news = visitor.page.getByText('A new version of Stellwerk is out').first(),
          works = visitor.page.getByText(there).first();
        await news
          .or(works)
          .first()
          .waitFor({ timeout: 30_000 })
          .catch(() => {});
        check(
          kept ? await works.count() : (await works.count()) || (await news.count()),
          kept
            ? `${what} works on a page of the version before`
            : `${what} works on a page two versions old, or it says that there is a new one`,
        );
        check(
          !/TypeError|Failed to fetch|dynamically imported|Something went wrong/.test(await visitor.words()),
          `${what} shows no words of the browser on an old page`,
        );
        if (!kept && (await news.count()))
          check(
            await visitor.page.getByRole('button', { name: /Reload/ }).count(),
            'the word of a new version offers to reload',
          );
        await visitor.close();
      }
  },
};
