// Somebody with the page open: what they do, and what can be seen of it.
import { join } from 'node:path';
import type { Browser, BrowserContextOptions, Page } from 'playwright-core';
import { studio } from '../smoke/app.ts';
import { handIn3D } from '../smoke/hand.ts';
import { openProfile } from '../smoke/profile.ts';

export type Visiting = {
  preferences?: Record<string, unknown>;
  device?: BrowserContextOptions;
  /** Before the page opens, for what has to be there from its first moment. */
  prepare?(page: Page): Promise<unknown>;
  /** What the page is opened with behind its address. */
  hash?: string;
  /** Opens in the flat view, and does not wait for 3D. */
  flat?: true;
  /** Leave the welcome where it is. */
  greeted?: false;
  /** Lines of the console that this visit brings about itself. */
  expects?: RegExp;
};

/** The studio as people have it, not as it is spared for a computer without a graphics chip. */
const AS_IT_IS = { animations: true, studioEnvironment: true, slow3D: true, welcome: 'open' };

/** What of the open rack is chosen, in hand or shown. */
type State = {
  hand: { kind: string; cable?: { from?: { instanceId: string; portId: string } } };
  selection: { kind: string };
  focusedId: string | null;
  menuCableId: string | null;
};

export async function openVisitor(browser: Browser, url: string, out: string, visiting: Visiting) {
  const { page, problems, quiet, close } = await openProfile(
    browser,
    new URL(url).origin,
    { ...AS_IT_IS, ...visiting.preferences },
    { viewport: { width: 1440, height: 900 }, ...visiting.device },
  );
  const app = studio(page),
    hand = handIn3D(page);
  await visiting.prepare?.(page);

  /** Until 3D is there and nothing moves. */
  async function arrive() {
    await app.seeIn3D();
    await app.seeAllLoaded();
    await hand.atRest();
  }
  async function reload() {
    await app.seeAllLoaded();
    await quiet();
    await page.reload();
    await arrive();
  }
  /** Whatever is open or chosen is let go, and the whole desk is in view. */
  async function stepBack() {
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    // From the rack to the desk, whichever was in view.
    await page.keyboard.press('0');
    await page.keyboard.press('0');
    await page.mouse.move(2, 500);
    await hand.atRest();
  }

  const keep = (name: string) => page.screenshot({ path: join(out, `${name}.png`) });
  try {
    await page.goto(`${url}${visiting.hash ?? ''}`);
    if (visiting.flat) await app.see2D();
    else await arrive();
    if (visiting.greeted !== false && !visiting.hash) {
      await page.getByRole('button', { name: 'Just look around' }).click();
      if (!visiting.flat) await hand.atRest();
    }
  } catch (error) {
    // Nobody has the visitor yet who could keep it.
    await keep('did-not-open').catch(() => {});
    throw error;
  }

  return {
    page,
    app,
    hand,
    arrive,
    reload,
    stepBack,
    state: () =>
      page.evaluate(() => {
        const { hand, selection, focusedId, menuCableId } = (
          window as unknown as { __stellwerkTest: { studio(): State } }
        ).__stellwerkTest.studio();
        return { hand, selection, focusedId, menuCableId };
      }),
    /** Everything that is written on the page. */
    words: () => page.locator('body').innerText(),
    /** Keeps the picture for whoever looks at the night later. */
    keep,
    problems: () => problems.filter(problem => !visiting.expects?.test(problem)),
    close,
  };
}

export type Visitor = Awaited<ReturnType<typeof openVisitor>>;
