import { chromium, type Browser, type Page, type Request } from 'playwright-core';
import { serveFolder } from '../../../smoke/staticSite.ts';
import { takeClock, type Clock } from './clock.ts';
import type { Format } from '../format.ts';
import type { DeskFile } from '../rack/deskFile.ts';
import { watchWall } from './wall.ts';

/** Where the app begins: what stands on the desk, and in which view. */
type Scenery = { desk: DeskFile; settings?: Readonly<Record<string, unknown>> };

export type Stage = {
  page: Page;
  clock: Clock;
  /** Waits until everything that is on its way has come, while time stands. */
  loaded(): Promise<void>;
  close(): Promise<void>;
  /** Throws when the app failed or asked for a wall picture of others. */
  check(): void;
};

/** Someone who has been here before: nothing is explained to them, and every picture is drawn as it is asked for. */
const SETTLED_IN = {
  welcome: 'done',
  firstSteps: { learnt: ['look', 'cable', 'sound', 'module', 'desk'], plugged: true, closed: true },
  dragTipsSeen: 99,
  view: '3D',
  frameRate: 'fastest',
};
/** The desk of the film takes the way of the examples into the app. */
const FILMED = { name: 'film', title: 'Film', description: '', racks: 1, modules: 1, devices: 0 };
const PATIENCE_MS = 120_000;
/** The floor, the rug and the plants follow the first picture. */
const ROOM_FOLLOWS_MS = 8000;
const NOTICES_GO_MS = 15_000;
/** No picture and no file was on its way for this long. */
const QUIET_MS = 700;

export const openBrowser = () =>
  chromium.launch({
    channel: 'chrome',
    executablePath: process.env.CHROME,
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--hide-scrollbars'],
  });

/** The app keeps what stood there before when a file doesn't open, and a film of that would be of the wrong desk. */
async function opened(page: Page, { racks }: DeskFile) {
  const shown = await page.locator('.rack-name').allTextContents(),
    missing = racks.filter(name => !shown.includes(name));
  if (!missing.length) return;
  const said = await page.locator('.k-notice').allTextContents();
  throw new Error(
    `the desk did not open, ${missing.join(' and ')} not there; the app says: ${said.join(' ') || 'nothing'}`,
  );
}

/** Opens the built app in a clean profile and brings it to where a shot can begin. Time is `held` from then on. */
export async function openStage(
  browser: Browser,
  site: string,
  format: Format,
  { desk, settings }: Scenery,
): Promise<Stage> {
  const server = await serveFolder(site, '/'),
    context = await browser.newContext({
      viewport: { width: format.width / format.scale, height: format.height / format.scale },
      deviceScaleFactor: format.scale,
    });
  context.setDefaultTimeout(PATIENCE_MS);
  await context.addInitScript(
    chosen => {
      for (const [name, value] of Object.entries(chosen))
        localStorage.setItem(`stellwerk.${name}`, JSON.stringify(value));
    },
    { ...SETTLED_IN, ...settings },
  );
  await context.route('**/data/examples/index.json', route => route.fulfill({ json: { examples: [FILMED] } }));
  await context.route(`**/data/examples/${FILMED.name}.stellwerk`, route => route.fulfill({ body: desk.file }));
  const wall = await watchWall(context, site),
    page = await context.newPage(),
    clock = await takeClock(page);
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(error.message));
  const pending = new Set<Request>();
  let asked = Date.now();
  page.on('request', request => {
    pending.add(request);
    asked = Date.now();
  });
  const settled = (request: Request) => {
    pending.delete(request);
    asked = Date.now();
  };
  page.on('requestfinished', settled);
  page.on('requestfailed', settled);

  const loaded = async () => {
    const giveUp = Date.now() + PATIENCE_MS;
    do {
      if (Date.now() > giveUp)
        throw new Error(`still loading: ${[...pending].map(request => request.url()).join(', ') || 'ever more'}`);
      await new Promise(done => setTimeout(done, QUIET_MS / 2));
    } while (pending.size || Date.now() - asked < QUIET_MS);
  };
  await page.goto(`${server.url}#example=${FILMED.name}`);
  await page.locator('#start').waitFor({ state: 'detached' });
  await page.locator('.rack3d-layer--shown [data-testid="rack3d-canvas"]').waitFor();
  await new Promise(done => setTimeout(done, ROOM_FOLLOWS_MS));
  await loaded();
  await opened(page, desk);
  await clock.set('held');
  // The line that says what came in has had its time.
  await clock.step(NOTICES_GO_MS);
  await clock.step(NOTICES_GO_MS);

  return {
    page,
    clock,
    loaded,
    async close() {
      await context.close();
      await server.close();
    },
    check() {
      wall.check();
      if (problems.length) throw new Error(`the app failed: ${problems.join('; ')}`);
    },
  };
}
