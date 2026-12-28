// The last rack of a desk with devices deleted in one window: the other one stays on the desk, and however the rack comes
// back it stands there with its cables, and with what was added meanwhile.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

/** Those of the example one starts with: Night Shift and a TR-1000 beside it. */
const plugged = 26;

function deskOf(page: Page) {
  const gear = page.locator('[data-testid=rack2d] [data-thing-kind="gear"]'),
    cables = page.locator('[data-testid=rack2d] .rack2d-cable'),
    rackName = page.locator('[data-testid=rack-menu] .rack-name', { hasText: 'Night Shift' });
  return {
    /** The desk is in view by itself, named after its devices. */
    async withoutRack(name: string) {
      await page.locator('[data-testid=desk-name] .rack-name', { hasText: name }).waitFor();
      await gear.first().waitFor();
      assert.equal(await cables.count(), 0, 'no cable of the deleted rack is left hanging');
    },
    async holds(devices: number, plugged: number) {
      await rackName.waitFor();
      await cables.nth(plugged - 1).waitFor();
      assert.deepEqual([await gear.count(), await cables.count()], [devices, plugged]);
    },
    async deleteRack() {
      await page.bringToFront();
      await page.getByTestId('rack-menu').getByRole('button').click();
      await page.getByRole('menuitem', { name: 'Delete…' }).click();
      await page.getByRole('button', { name: 'Delete', exact: true }).filter({ hasText: 'Delete' }).click();
      await studio(page).saved(/^Deleted Night Shift. Its desk stays, with 1 device$/);
    },
  };
}

scenario('pointer: the last rack of a desk deleted in another window', startServer, async (server, newProfile) => {
  const profile = await newProfile(FLAT),
    { page } = profile,
    here = deskOf(page);
  await page.goto(server.url);
  await studio(page).see2D();
  await here.holds(1, plugged);

  // The last rack of all cannot be deleted.
  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await page.locator('[data-testid=rack-menu] .rack-name', { hasNotText: 'Night Shift' }).waitFor();
  await page.keyboard.press('b');
  await page
    .getByTestId('planning-racks')
    .getByRole('button', { name: /^Night Shift.*module/ })
    .click();
  await here.holds(1, plugged);

  const second = await page.context().newPage(),
    there = deskOf(second);
  await second.goto(server.url);
  await there.holds(1, plugged);

  // The offer stands for six seconds, in which a window behind another one may not draw often enough for a pointer.
  const broughtBack = second
    .locator('.notice-place', { hasText: 'Night Shift was deleted in another window' })
    .getByRole('button', { name: 'Bring it back' })
    .dispatchEvent('click');
  await here.deleteRack();
  await broughtBack;
  await second.bringToFront();
  await there.holds(1, plugged);
  await page.bringToFront();
  await here.holds(1, plugged);

  await here.deleteRack();
  await second.bringToFront();
  await there.withoutRack('TR-1000');
  await second.keyboard.press('Shift+A');
  await second
    .getByTestId('desk-choice')
    .getByRole('button', { name: /^Blackbox/ })
    .click();
  await studio(second).saved(/^Added the Blackbox/);
  await page.bringToFront();
  await here.withoutRack('TR-1000 and 1 more');
  await page.keyboard.press('ControlOrMeta+z');
  await here.holds(2, plugged);
  await second.bringToFront();
  await there.holds(2, plugged);
  await profile.quiet();
  for (const [each, desk] of [
    [page, here],
    [second, there],
  ] as const) {
    await each.bringToFront();
    await each.reload();
    await desk.holds(2, plugged);
  }
});
