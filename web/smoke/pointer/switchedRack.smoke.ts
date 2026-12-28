// Another rack of the desk is taken to hand from the bar; the desk stays the same one, also in a new window.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: another rack of the desk is taken to hand', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    app = studio(page),
    atHand = (name: string, on = page) => on.locator('[data-testid=rack-menu] .rack-name', { hasText: name }).waitFor(),
    besides = (on = page) => on.locator('[data-testid=rack2d] [data-thing-kind="rack"]');
  await page.goto(server.url);
  await app.see2D();
  // The rack is there a moment before the desk it stands on.
  await app.gearOnDesk().first().waitFor();
  const devices = await app.gearOnDesk().count();
  await page.keyboard.press('b');
  const racks = page.getByTestId('planning-racks');
  await racks.getByRole('button', { name: /^Night Shift\b.*module/ }).hover();
  await racks.getByRole('button', { name: 'Duplicate as variation' }).first().click();
  await page.getByRole('textbox', { name: 'Name of the rack' }).fill('Spare');
  await page.keyboard.press('Enter');
  await atHand('Spare');
  await besides().waitFor();

  await page.getByRole('button', { name: 'What else is on the desk' }).click();
  await page.getByRole('menuitemradio', { name: 'Night Shift' }).click();
  await atHand('Night Shift');
  await besides().waitFor();
  assert.equal(await app.gearOnDesk().count(), devices);

  // A new window opens the rack used last, on its desk, and still takes back what was done to that desk before.
  const later = await page.context().newPage();
  later.on('pageerror', error => assert.fail(error));
  await later.goto(server.url);
  await atHand('Night Shift', later);
  await besides(later).waitFor();
  await later.keyboard.press('ControlOrMeta+z');
  await studio(later).saved(/^Undone/);
  await besides(later).waitFor({ state: 'detached' });
  assert.equal(await studio(later).gearOnDesk().count(), devices);
});
