// The published page as somebody new finds it, in 3D first: `make site` below /stellwerk/.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import desk from '../../data/examples/night-shift/desk.json' with { type: 'json' };
import begun from '../../data/examples/night-shift/rack.json' with { type: 'json' };
import { FEEDBACK } from '../src/workbench/addresses.ts';
import { studio } from './app.ts';
import { devicesOn, followGuide, idsOf } from './beginning.ts';
import { ROOT, scenario } from './scenario.ts';
import { serveFolder } from './staticSite.ts';

const devices = devicesOn(desk);

/** About offers the way to the feedback issue, where a pointer can reach it. */
async function findFeedback(page: Page) {
  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'About Stellwerk' }).click();
  const link = page.getByRole('link', { name: 'Leave feedback' });
  assert.equal(await link.getAttribute('href'), FEEDBACK);
  await link.click({ trial: true });
  await page.getByRole('dialog', { name: 'Stellwerk' }).getByRole('button', { name: 'Close' }).click();
  await link.waitFor({ state: 'detached' });
}

scenario(
  'browser mode, a new visitor',
  () => serveFolder(join(ROOT, 'build/site'), '/stellwerk/'),
  async (site, newProfile) => {
    const { page, quiet } = await newProfile(),
      app = studio(page);
    await page.goto(site.url);
    await app.seeIn3D();
    // Behind the module search the studio stays to be seen and reached: the room's own light does the dimming.
    await page.keyboard.press('a');
    const search = page.getByTestId('module-search');
    await search.waitFor();
    assert.equal(await search.evaluate(over => getComputedStyle(over).pointerEvents), 'none');
    await page.keyboard.press('Escape');
    await search.waitFor({ state: 'detached' });
    await findFeedback(page);
    await app.changeTo2D();
    await findFeedback(page);
    assert.deepEqual(await app.modulesShown(), idsOf(begun));
    await app
      .gearOnDesk()
      .nth(devices - 1)
      .waitFor();
    await followGuide(page);

    // The first change keeps all of it, the desk as well.
    const { to } = await app.moveElsewhere('grit');
    await app.seeAllLoaded();
    await quiet();
    await page.reload();
    await app.standsAt('grit', to);
    assert.deepEqual(await app.modulesShown(), idsOf(begun));
    // The devices follow the rack.
    await app
      .gearOnDesk()
      .nth(devices - 1)
      .waitFor();
  },
);
