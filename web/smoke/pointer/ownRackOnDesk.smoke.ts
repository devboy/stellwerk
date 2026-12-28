// A rack of one's own goes from the choice of what to add onto the desk, as it is after another window has changed it.
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: one of your racks is put on the desk', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    app = studio(page),
    atHand = page.locator('[data-testid=rack-menu] .rack-name'),
    racks = page.getByTestId('planning-racks');
  await page.goto(server.url);
  await app.see2D();
  await page.keyboard.press('b');
  await racks.getByRole('button', { name: /^Night Shift\b.*module/ }).hover();
  await racks.getByRole('button', { name: 'Duplicate as variation' }).first().click();
  await page.getByRole('textbox', { name: 'Name of the rack' }).fill('Spare');
  await page.keyboard.press('Enter');
  await atHand.filter({ hasText: 'Spare' }).waitFor();

  // It came to the desk beside the first one, and is taken off again.
  await page.getByTestId('rack-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'Take off the desk' }).click();
  await atHand.filter({ hasText: 'Night Shift' }).waitFor();

  const choice = page.getByTestId('desk-choice'),
    offer = page.getByTestId('rack-picker').getByRole('button', { name: /^Spare / });
  await page.keyboard.press('Shift+A');
  await choice.getByRole('button', { name: /^One of your racks/ }).click();
  const { length } = await app.modulesShown();
  await offer.getByText(new RegExp(`^${length} modules`)).waitFor();

  const second = await page.context().newPage();
  await second.goto(server.url);
  await studio(second).see2D();
  await second.keyboard.press('b');
  await second
    .getByTestId('planning-racks')
    .getByRole('button', { name: /^Spare / })
    .click();
  await second.locator('[data-testid=rack-menu] .rack-name', { hasText: 'Spare' }).waitFor();
  await studio(second).addModule('Steppy');
  await offer.getByText(new RegExp(`^${length + 1} modules`)).waitFor();

  await page.bringToFront();
  await offer.click();
  await app.saved(/^Added Spare/);
  await page.locator('[data-testid=rack2d] [data-thing-kind="rack"]').waitFor();
});
