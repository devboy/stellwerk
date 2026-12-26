// node --experimental-strip-types web/tools/gearPictures.ts <built page> <out dir> <maker>/<model> [values as JSON]: a device from
// every view of the gear page, and each of its sides in 2D beside what its data says. `make gear-page` builds the page.
// CHROME names another Chrome than the usual one.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { serveFolder } from '../smoke/staticSite.ts';

const [page, out, gear, values = '{}'] = process.argv.slice(2);
if (!page || !out || !gear) throw new Error('usage: gearPictures.ts <built page> <out dir> <maker>/<model> [values]');
await mkdir(out, { recursive: true });
const site = await serveFolder(page, '/'),
  browser = await chromium.launch({
    channel: process.env.CHROME ? undefined : 'chrome',
    executablePath: process.env.CHROME,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
  });
try {
  const tab = await browser.newPage({ viewport: { width: 1600, height: 1290 }, deviceScaleFactor: 1.25 });
  tab.on('console', message => ['error', 'warning'].includes(message.type()) && console.error(message.text()));
  tab.on('pageerror', error => console.error(error));
  await tab.goto(`${site.url}gear.html?gear=${gear}&values=${encodeURIComponent(values)}`);
  const rests = () =>
    tab.waitForFunction(() => document.documentElement.dataset.rests === 'true', undefined, { timeout: 120_000 });
  const views = tab.locator('[data-view]');
  await views.first().waitFor();
  for (const button of await views.all()) {
    const view = await button.getAttribute('data-view');
    await button.click();
    await rests();
    await tab.locator('.stage').screenshot({ path: join(out, `${view}.png`) });
  }
  for (const side of await tab.locator('[data-side]').all())
    await side.screenshot({ path: join(out, `2d-${await side.getAttribute('data-side')}.png`) });
} finally {
  await browser.close();
  await site.close();
}
