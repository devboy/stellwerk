// Another rack of the desk is taken to hand from the bar; the desk stays the same one, also after a reload.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: another rack of the desk is taken to hand', startServer, async (server, newProfile) => {
  const { page, quiet } = await newProfile({ view: '2D' }),
    app = studio(page),
    atHand = (name: string) => page.locator('[data-testid=rack-menu] .rack-name', { hasText: name }).waitFor(),
    besides = page.locator('[data-testid=rack2d] [data-thing-kind="rack"]');
  await page.goto(server.url);
  await app.see2D();
  const devices = await app.gearOnDesk().count();
  await page.keyboard.press('b');
  const racks = page.getByTestId('planning-racks');
  await racks.getByRole('button', { name: /^Night Shift\b/ }).hover();
  await racks.getByRole('button', { name: 'Duplicate as variation' }).first().click();
  await page.getByRole('textbox', { name: 'Name of the rack' }).fill('Spare');
  await page.keyboard.press('Enter');
  await atHand('Spare');
  await besides.waitFor();

  await page.getByRole('button', { name: 'What else is on the desk' }).click();
  await page.getByRole('menuitem', { name: 'Night Shift' }).click();
  await atHand('Night Shift');
  await besides.waitFor();
  assert.equal(await app.gearOnDesk().count(), devices);

  await app.seeAllLoaded();
  await quiet();
  await page.reload();
  await atHand('Night Shift');
  await besides.waitFor();
  // What was done to the desk before the reload is still taken back.
  await page.keyboard.press('ControlOrMeta+z');
  await app.saved(/^Undone/);
  await besides.waitFor({ state: 'detached' });
  assert.equal(await app.gearOnDesk().count(), devices);
});
