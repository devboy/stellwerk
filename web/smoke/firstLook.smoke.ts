// The first look at the published page in 3D, with the pointer: `make site` below /stellwerk/.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { studio } from './app.ts';
import { STEPS } from './hand.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

/** Turns the view by a drag on the floor, and waits until the picture is another one. */
async function lookAround(page: Page) {
  const picture = page.locator('.rack3d-layer--shown [data-testid="rack3d-canvas"]'),
    seen = () => picture.screenshot({ animations: 'disabled' });
  let still = await seen();
  for (let now = await seen(); !now.equals(still); now = await seen()) still = now;
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width * 0.1, height * 0.8);
  await page.mouse.down();
  await page.mouse.move(width * 0.35, height * 0.8, { steps: STEPS });
  await page.mouse.up();
  await page.mouse.move(2, 2);
  const end = Date.now() + 120_000;
  while ((await seen()).equals(still)) assert.ok(Date.now() < end, 'a drag does not turn the view');
}

scenario(
  'main paths, the first look',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    // Whoever chose anything before is no first visitor, so the welcome is asked for.
    const { page } = await newProfile({ welcome: 'open' }),
      app = studio(page);
    await page.goto(site.url);
    await app.seeIn3D();
    const welcome = page.getByRole('button', { name: 'Just look around' });
    await welcome.click();
    await welcome.waitFor({ state: 'detached' });
    await lookAround(page);
  },
);
