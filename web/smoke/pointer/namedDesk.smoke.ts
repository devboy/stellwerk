// A desk with a name: named with a rack and devices on it, kept over a reload, renamed in the top bar, taken back and
// cleared there; and an empty one that stays in the list and is left for the other through its name.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: a named desk', startServer, async (server, newProfile) => {
  const profile = await newProfile({ view: '2D' }),
    { page } = profile,
    app = studio(page);
  await page.goto(server.url);
  await app.see2D();

  const title = page.locator('[data-testid=desk-title] .rack-name'),
    called = (name: string) => title.filter({ hasText: name }).waitFor(),
    rack = page.locator('[data-testid=rack-menu] .rack-name'),
    field = page.getByRole('textbox', { name: 'Name of the desk' });
  /** Chooses in the menu of the desk's name; the desks there say which of them is open. */
  const fromName = async (entry: string, role: 'menuitem' | 'menuitemradio' = 'menuitem') => {
    await page.getByTestId('desk-title').getByRole('button').click();
    await page.getByRole(role, { name: entry }).click();
  };
  const nameIt = async (name: string) => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('Name this desk');
    await page.keyboard.press('Enter');
    await field.fill(name);
    await page.keyboard.press('Enter');
    await called(name);
  };

  await page.keyboard.press('Shift+A');
  await page
    .getByTestId('desk-choice')
    .getByRole('button', { name: /^Blackbox/ })
    .click();
  await app.saved(/^Added the Blackbox/);
  await nameIt('Live set');
  await profile.quiet();
  await page.reload();
  await called('Live set');
  await rack.filter({ hasText: 'Night Shift' }).waitFor();
  await app.gearOnDesk().nth(1).waitFor();

  await fromName('Rename');
  await field.fill('Studio');
  await page.keyboard.press('Enter');
  await called('Studio');
  await app.undo();
  await called('Live set');

  // Cleared, it is a desk without a name again, which the bar does not name.
  await fromName('Rename');
  assert.equal(await field.getAttribute('placeholder'), 'Night Shift');
  await field.fill('');
  await page.keyboard.press('Enter');
  await title.waitFor({ state: 'detached' });
  await app.undo();
  await called('Live set');

  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByTestId('planning-new').getByText('Without a rack').click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await page.locator('[data-testid=desk-name] .rack-name', { hasText: 'New desk' }).waitFor();
  await nameIt('Rehearsal room');

  await fromName('Live set', 'menuitemradio');
  await called('Live set');
  await rack.filter({ hasText: 'Night Shift' }).waitFor();

  await page.keyboard.press('b');
  const list = page.getByTestId('planning-racks');
  await list.getByRole('button', { name: /^Rehearsal room Nothing on it yet/ }).waitFor();
  await list.getByRole('button', { name: /^Live set Open now · 1 rack, 2 devices/ }).waitFor();
  // The keys of the list are about the open rack, not the desk it stands on: one of them deletes.
  await page.keyboard.press('r');
  assert.equal(await list.getByRole('textbox', { name: 'Name' }).inputValue(), 'Night Shift');
});
