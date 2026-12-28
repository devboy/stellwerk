/** A page of a build as the scenes drive it: opening it the same way every time, and waiting until it holds still. */
import type { Browser, Page } from 'playwright-core';

export type Desk = 'first' | 'vile';
const LOOK_MS = 900;
/** In software a frame of the large desk takes seconds, and until it holds still it takes minutes. */
const PATIENCE_MS = 10 * 60_000;

const REPORT = () => (window as unknown as { __stellwerkTest?: { studio(): Report } }).__stellwerkTest?.studio();
type Report = { atRest: boolean; backsStill: boolean; view: '2D' | '3D'; hung(): number };

export async function openStudio(
  browser: Browser,
  url: string,
  size: { width: number; height: number },
  { desk, welcome }: { desk: Desk; welcome: boolean },
) {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  context.setDefaultTimeout(PATIENCE_MS);
  await context.addInitScript(welcome => {
    const chosen = { animations: false, slow3D: true, ...(welcome ? {} : { welcome: 'done' }) };
    for (const [name, value] of Object.entries(chosen))
      if (localStorage.getItem(`stellwerk.${name}`) === null)
        localStorage.setItem(`stellwerk.${name}`, JSON.stringify(value));
  }, welcome);
  const page = await context.newPage(),
    pending = new Set<unknown>(),
    faults: string[] = [];
  page.on('pageerror', error => faults.push(error.message));
  context.on('request', request => pending.add(request));
  context.on('requestfinished', request => pending.delete(request));
  context.on('requestfailed', request => pending.delete(request));
  await page.goto(url);
  await page.locator('.rack3d-layer[data-ready]').waitFor({ state: 'attached' });
  const studio = { page, faults, press, still, close: () => context.close() };

  /**
   * The picture once nothing is being loaded or moved and three looks at it, a moment apart, are the same: sharper
   * faces arrive after the picture has first come to rest.
   */
  async function still(): Promise<Buffer> {
    const end = Date.now() + PATIENCE_MS;
    let before: Buffer | null = null,
      same = 0,
      cables = -1;
    for (;;) {
      await page.waitForTimeout(LOOK_MS);
      const state = await page.evaluate(report => {
        const now = new Function(`return (${report})()`)() as Report | undefined;
        return now && { rest: now.atRest && now.backsStill, cables: now.hung() };
      }, REPORT.toString());
      const settled = state?.rest && !pending.size && state.cables === cables;
      cables = state?.cables ?? -1;
      const now = settled ? await page.screenshot({ animations: 'disabled', caret: 'hide' }) : null;
      same = now && before?.equals(now) ? same + 1 : 0;
      if (now && same === 2) return now;
      before = now;
      if (Date.now() > end) throw new Error('the picture does not hold still');
    }
  }
  async function press(...keys: string[]) {
    for (const key of keys) {
      await page.keyboard.press(key);
      await page.waitForTimeout(300);
    }
  }

  if (desk === 'vile') await openExample(page, press);
  await still();
  return studio;
}

export type Studio = Awaited<ReturnType<typeof openStudio>>;

/** Brings the large example in the way a user does: from the page that opens files. */
async function openExample(page: Page, press: (...keys: string[]) => Promise<void>) {
  await press('/');
  await page.keyboard.type('Open…');
  await press('Enter');
  await page
    .getByRole('button', { name: /Vile Tensor/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Vile Tensor Drums' }).waitFor();
  // The pointer goes to where nothing lights up under it.
  await page.mouse.move(2, 2);
}
