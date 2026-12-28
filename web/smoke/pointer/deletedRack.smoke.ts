// A rack deleted in one window goes from the other, and Undo brings it back in both, also after the other saved the list.
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

/** The Racks sheet of a window. */
function racksOf(page: Page) {
  const sheet = page.getByTestId('planning-racks'),
    // A desk may go by the same name as its rack; only the rack says how many modules it has.
    row = (name: string) => sheet.getByRole('button', { name: new RegExp(`^${name}\\b.*module`) });
  return {
    row,
    deleted: sheet.getByText('1 deleted, can be brought back'),
    async open() {
      await page.keyboard.press('b');
      await sheet.waitFor();
    },
    /** One of the tools beside a rack, which show while it is pointed at. */
    async use(name: string, label: string) {
      await row(name).hover();
      await row(name).locator('xpath=..').getByRole('button', { name: label, exact: true }).click();
    },
    async rename(name: string, next: string) {
      await this.use(name, 'Rename');
      await sheet.getByRole('textbox', { name: 'Name' }).fill(next);
      await page.keyboard.press('Enter');
      await row(next).waitFor();
    },
  };
}

scenario('pointer: a deleted rack comes back in two windows', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT),
    app = studio(page),
    here = racksOf(page);
  await page.goto(server.url);
  await app.see2D();
  await here.open();
  await here.use('Night Shift', 'Duplicate as variation');
  await page.getByRole('textbox', { name: 'Name of the rack' }).fill('Spare');
  await page.keyboard.press('Enter');
  await page.locator('[data-testid=rack-menu] .rack-name', { hasText: 'Spare' }).waitFor();

  const second = await page.context().newPage(),
    there = racksOf(second);
  await second.goto(server.url);
  await studio(second).see2D();
  await there.open();
  await there.row('Spare').waitFor();

  await page.bringToFront();
  await here.open();
  await here.use('Spare', 'Delete');
  await page.getByText('Delete Spare?').waitFor();
  await page.getByRole('button', { name: 'Delete', exact: true }).filter({ hasText: 'Delete' }).click();
  await app.saved(/^Deleted Spare/);
  await there.deleted.waitFor();

  await there.rename('Night Shift', 'Main');
  await here.row('Main').waitFor();
  await page.keyboard.press('ControlOrMeta+z');
  await here.row('Spare').waitFor();
  await there.row('Spare').waitFor();
  await there.deleted.waitFor({ state: 'detached' });
});
