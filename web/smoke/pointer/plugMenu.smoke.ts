// A click on a plug chooses its cable and a drag pulls it out, on a desk without a rack as on one with a rack.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

async function add(page: Page, model: string) {
  await page.locator('header').getByRole('button', { name: 'Add gear or a rack' }).click();
  await page
    .getByTestId('desk-choice')
    .getByRole('button', { name: new RegExp(`^${model}`) })
    .first()
    .click();
  await studio(page).saved(new RegExp(`^Added the ${model}`));
}

/** Cables two devices, then clicks a plug of the chosen cable and drags it. */
async function clickAndDrag(page: Page) {
  const jack = (port: string) => page.locator(`[data-testid=rack2d] [data-testid$="-${port}"]`).first(),
    menu = page.getByRole('button', { name: 'at the end' }),
    held = page.getByText('Click the other jack');
  await page.keyboard.press('c');
  await jack('bdOut').click();
  await jack('audioIn').click();
  // The cable just plugged in is the chosen one, so that this is already the second time it is chosen.
  await menu.waitFor();
  const box = (await jack('audioIn').boundingBox())!,
    x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.mouse.click(x, y);
  await menu.waitFor();
  assert.equal(await held.count(), 0, 'a click pulled the plug');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 120, { steps: 4 });
  await menu.waitFor({ state: 'hidden' });
  await page.mouse.up();
}

scenario('pointer: a plug is clicked and dragged on both kinds of desk', startServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' });
  await page.goto(server.url);
  await studio(page).see2D();
  await add(page, 'Blackbox');
  await clickAndDrag(page);

  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByTestId('planning-new').getByText('Without a rack').click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await page.locator('[data-testid=desk-name]').waitFor();
  await add(page, 'TR-1000');
  await add(page, 'Blackbox');
  await clickAndDrag(page);
});
