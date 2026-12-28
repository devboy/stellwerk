// The paths everybody takes, on the published page and with the pointer: `make site` below /stellwerk/. What the scenarios
// of browserMode.smoke.ts have, moving, undo, devices and the example's link, is not here again.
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
  'main paths',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    // Whoever chose anything before is no first visitor, so the welcome is asked for.
    const { page, quiet } = await newProfile({ welcome: 'open' }),
      app = studio(page);
    await page.goto(site.url);
    await app.seeIn3D();
    const welcome = page.getByRole('button', { name: 'Just look around' });
    await welcome.click();
    await welcome.waitFor({ state: 'detached' });
    await lookAround(page);

    await app.changeTo2D();
    await app.addModule('Steppy');
    const { cables } = await app.rack();
    await page.keyboard.press('c');
    await app.patch(['maths', 'out3'], ['vca', 'in4']);
    // The cable just plugged in is the chosen one.
    await app.tagChosenCable('Walk');
    await page.keyboard.press('Escape');
    await app.cableMenu.waitFor({ state: 'hidden' });
    const mine = await app.rack();
    assert.equal(mine.cables, cables + 1);

    await app.seeAllLoaded();
    await quiet();
    await page.reload();
    await app.see2D();
    // The devices and their cables follow the rack.
    await app.gearOnDesk().waitFor();
    assert.deepEqual(await app.rack(), mine);
    await app.press(app.plugAt('vca', 'in4'));
    await app.cableMenu.getByText('Walk').waitFor();
    await page.keyboard.press('Escape');

    const other = await newProfile({ view: '2D' }),
      visitor = studio(other.page);
    await other.page.goto(await app.copyLink());
    await visitor.seeLinkedRack();
    await visitor.gearOnDesk().waitFor();
    assert.deepEqual(await visitor.rack(), mine);
    await other.close();

    await page.keyboard.press('v');
    await app.seeIn3D();
  },
);
