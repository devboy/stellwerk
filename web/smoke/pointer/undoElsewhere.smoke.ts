// A device is put on one desk, another desk is opened, and Undo there names the first one, goes there and only then
// takes the change back.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

scenario('pointer: Undo says where the last change was', startServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' }),
    app = studio(page),
    devices = page.locator('[data-testid=rack2d] [data-thing-kind="gear"]');
  await page.goto(server.url);
  await app.see2D();
  await devices.first().waitFor();
  const before = await devices.count();
  await page.keyboard.press('Shift+A');
  await page
    .getByTestId('desk-choice')
    .getByRole('button', { name: /^Blackbox/ })
    .click();
  await app.saved(/^Added the Blackbox/);
  await devices.nth(before).waitFor();

  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByTestId('planning-new').getByText('Without a rack').click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await page.locator('[data-testid=desk-name] .rack-name', { hasText: 'New desk' }).waitFor();
  // The name is there a moment before the desk is open, and until then Undo is refused. This is said once it is.
  await app.saved(/^Night Shift is under Desks and racks/);

  await page.keyboard.press('ControlOrMeta+z');
  await app.saved(/^Nothing left to undo here\. The last change was on Night Shift\.$/);
  await page.locator('.notice-place').getByRole('button', { name: 'Go there' }).click();
  await app.see2D();
  await devices.nth(before).waitFor();
  assert.equal(await devices.count(), before + 1, 'going there takes nothing back');

  // The rack is seen a moment before going there is done, and Undo is refused until then, which is said.
  const notice = page.locator('.notice-place'),
    refused = notice.getByText(/^Opening /);
  for (;;) {
    await page.keyboard.press('ControlOrMeta+z');
    await notice.getByText(/^(Undone:|Opening )/).waitFor();
    if (!(await refused.count())) break;
    await refused.waitFor({ state: 'hidden' });
  }
  await devices.nth(before).waitFor({ state: 'detached' });
});
