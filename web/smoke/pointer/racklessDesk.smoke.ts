// A desk without a rack, from start to finish: started, filled, cabled, reloaded, given a rack that goes again, found
// under Desks and racks, and handed to somebody by a link.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

function deskOf(page: Page) {
  const gear = page.locator('[data-testid=rack2d] [data-thing-kind="gear"]');
  return {
    gear,
    cables: page.locator('[data-testid=rack2d] .rack2d-cable'),
    name: (text: string) => page.locator('[data-testid=desk-name] .rack-name', { hasText: text }).waitFor(),
    rackName: page.locator('[data-testid=rack-menu] .rack-name'),
    plus: () => page.locator('header').getByRole('button', { name: 'Add gear or a rack' }).click(),
    async add(model: string) {
      await this.plus();
      await page
        .getByTestId('desk-choice')
        .getByRole('button', { name: new RegExp(`^${model}`) })
        .click();
      await studio(page).saved(new RegExp(`^Added the ${model}`));
    },
    async deleteRack() {
      await page.getByTestId('rack-menu').getByRole('button').click();
      await page.getByRole('menuitem', { name: 'Delete…' }).click();
      await page.getByRole('button', { name: 'Delete', exact: true }).filter({ hasText: 'Delete' }).click();
      await studio(page).saved(/Its desk stays, with 2 devices$/);
    },
  };
}

scenario('pointer: a desk without a rack', startServer, async (server, newProfile) => {
  const profile = await newProfile({ view: '2D' }),
    { page } = profile,
    app = studio(page),
    desk = deskOf(page);
  await page.goto(server.url);
  await app.see2D();

  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByTestId('planning-new').getByText('Without a rack').click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await desk.name('New desk');

  await desk.add('Blackbox');
  await desk.add('TR-1000');
  await desk.name('Blackbox and 1 more');
  const [first, second] = await desk.gear.evaluateAll(shown => shown.map(item => item.getAttribute('data-thing-id')!));
  const jack = (thing: string, port: string) =>
    page.locator(`[data-testid=rack2d] [data-thing-id="${thing}"] [data-testid$="-${port}"]`).first();
  await page.keyboard.press('c');
  await page.getByText('Click a jack').waitFor();
  await jack(second!, 'mixOutL').click();
  await page.getByText('Click the other jack').waitFor();
  // Undo that is asked for while the cable is still being saved takes it back as soon as it is.
  let answer = () => {};
  const answered = new Promise<void>(resolve => (answer = resolve)),
    saves = '**/api/desks/**';
  await page.route(saves, async route => {
    await answered;
    await route.continue();
  });
  const asked = page.waitForRequest(saves);
  await jack(first!, 'audioIn').click();
  await asked;
  await page.keyboard.press('ControlOrMeta+z');
  answer();
  await app.saved(/^Undone:/);
  await page.unroute(saves);
  await desk.cables.first().waitFor({ state: 'detached' });
  await app.redo();
  await desk.cables.first().waitFor();

  await profile.quiet();
  await page.reload();
  await desk.name('Blackbox and 1 more');
  await desk.cables.first().waitFor();
  assert.equal(await desk.gear.count(), 2);

  await page.keyboard.press('v');
  await app.seeIn3D();
  await page.keyboard.press('v');
  await desk.gear.first().waitFor();

  await desk.plus();
  await page
    .getByTestId('desk-choice')
    .getByRole('button', { name: /^New rack/ })
    .click();
  await page.getByRole('button', { name: 'Put it on the desk' }).click();
  await desk.rackName.waitFor();
  const rack = await desk.rackName.textContent();

  await desk.deleteRack();
  await desk.name('Blackbox and 1 more');
  assert.equal(await desk.gear.count(), 2);
  await page.locator('.notice-place').getByRole('button', { name: 'Undo' }).click();
  await desk.rackName.filter({ hasText: rack! }).waitFor();
  assert.equal(await desk.gear.count(), 2);
  await desk.deleteRack();
  await desk.name('Blackbox and 1 more');

  const racks = page.getByTestId('planning-racks'),
    row = racks.getByRole('button', { name: /^Blackbox and 1 more/ });
  await page.keyboard.press('b');
  await racks.getByRole('button', { name: /^Night Shift.*module/ }).click();
  await desk.rackName.filter({ hasText: 'Night Shift' }).waitFor();
  await page.keyboard.press('b');
  await row.getByText('2 devices').waitFor();
  await row.click();
  await desk.name('Blackbox and 1 more');
  await desk.cables.first().waitFor();

  // Deleting it from the list takes everything off, and Undo brings it back.
  await page.keyboard.press('b');
  await row.hover();
  await row.locator('xpath=..').getByRole('button', { name: 'Delete', exact: true }).click();
  await app.saved(/^Deleted Blackbox and 1 more/);
  await desk.name('New desk');
  await page.locator('.notice-place').getByRole('button', { name: 'Undo' }).click();
  await desk.name('Blackbox and 1 more');
  await page.keyboard.press('Escape');

  const link = await app.copyLink(),
    other = await newProfile({ view: '2D' });
  await other.page.goto(link.replace(/^https?:\/\/[^#]*/, server.url));
  const theirs = deskOf(other.page);
  await theirs.name('Blackbox and 1 more');
  await theirs.cables.first().waitFor();
  await other.page.getByRole('button', { name: 'Make it mine' }).first().click();
  await studio(other.page).saved(/^The desk is yours now/);
  await theirs.name('Blackbox and 1 more');
  assert.equal(await theirs.gear.count(), 2);
});
