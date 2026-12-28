// A clean browser profile with one page, which notes everything that should not happen on it.
import type { Browser, BrowserContextOptions, Page } from 'playwright-core';

export type Profile = Awaited<ReturnType<typeof openProfile>>;

/**
 * The user's own switches under Display. A runner draws 3D without a graphics chip, where the room around the rack and
 * a swaying cable cost more than half a minute of shaders and frames, so both are off. The app would keep 3D shut on such
 * a computer, so it has been asked for already.
 */
const PLAIN = { animations: false, studioEnvironment: false, slow3D: true };

/** In 2D, and on a runner 3D is not built behind it: only once the page is asked for it, as on any computer too slow for it. */
export const FLAT = { view: '2D', slow3D: false };

/** While a runner's processor still draws 3D, the page can go more than half a minute without giving a new frame. */
const PATIENCE_MS = 120_000;
/** Without a request for this long, the page is done loading. */
const QUIET_MS = 1000;

export async function openProfile(
  browser: Browser,
  origin: string,
  preferences: Record<string, unknown> = {},
  /** Another screen than a small desktop window, such as a phone's. */
  device: BrowserContextOptions = {},
) {
  const context = await browser.newContext({
    viewport: { width: 900, height: 640 },
    // Only Chrome asks before a page reads what was copied.
    ...(browser.browserType().name() === 'chromium' && { permissions: ['clipboard-read', 'clipboard-write'] }),
    ...device,
  });
  context.setDefaultTimeout(PATIENCE_MS);
  await context.addInitScript(
    chosen => {
      for (const [name, value] of Object.entries(chosen))
        if (localStorage.getItem(`stellwerk.${name}`) === null)
          localStorage.setItem(`stellwerk.${name}`, JSON.stringify(value));
    },
    { ...PLAIN, ...preferences },
  );
  const page: Page = await context.newPage();
  const console: string[] = [],
    problems: string[] = [],
    pending = new Set<unknown>();
  page.on('console', message => {
    console.push(`${message.type()}: ${message.text()}`);
    if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
  });
  page.on('pageerror', error => problems.push(`uncaught: ${error.message}`));
  context.on('request', request => {
    pending.add(request);
    const { protocol, origin: asked } = new URL(request.url());
    if (protocol !== 'data:' && protocol !== 'blob:' && asked !== origin)
      problems.push(`request to another origin: ${request.url()}`);
  });
  context.on('requestfinished', request => pending.delete(request));
  context.on('requestfailed', request => {
    pending.delete(request);
    problems.push(`request failed: ${request.url()} ${request.failure()?.errorText}`);
  });
  context.on('response', response => {
    if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`);
  });

  return {
    page,
    console,
    problems,
    /**
     * A reload would break off what is still loading, and that would look like a failed request. What the page loads ahead
     * comes in several goes, so it is quiet only once nothing was asked for in a while.
     */
    async quiet() {
      const until = Date.now() + 30_000;
      for (let still = 0; still < QUIET_MS; still = pending.size ? 0 : still + 50) {
        if (Date.now() > until) throw new Error(`${pending.size} requests are still not answered`);
        await page.waitForTimeout(50);
      }
    },
    close: () => context.close(),
  };
}
