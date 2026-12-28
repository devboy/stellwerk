// A new rack on a desk of its own, deleted: Undo takes one back to it and says so, Redo deletes it again, also across a
// reload; from the rack's menu and from the list, in 2D and in 3D.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

scenario(
  'pointer: a deleted rack on a desk of its own comes back into view',
  startServer,
  async (server, newProfile) => {
    const profile = await newProfile({ view: '2D' }),
      { page } = profile,
      app = studio(page),
      name = page.locator('[data-testid=rack-menu] .rack-name'),
      sheet = page.getByTestId('planning-racks');
    const inView = (rack: string) => name.filter({ hasText: rack }).waitFor();
    const confirm = () =>
      page.getByRole('button', { name: 'Delete', exact: true }).filter({ hasText: 'Delete' }).click();
    await page.goto(server.url);
    await app.see2D();
    await page.getByTestId('project-menu').getByRole('button').click();
    await page.getByRole('menuitem', { name: 'New desk…' }).click();
    await page.getByRole('button', { name: 'Start the new desk' }).click();
    await name.filter({ hasNotText: 'Night Shift' }).waitFor();
    const own = (await name.textContent())!;

    const fromMenu = async () => {
      await page.getByTestId('rack-menu').getByRole('button').click();
      await page.getByRole('menuitem', { name: 'Delete…' }).click();
      await confirm();
      await app.saved(/^Deleted /);
    };
    const fromList = async () => {
      await page.keyboard.press('b');
      const row = sheet.getByRole('button', { name: new RegExp(`^${own}\\b.*module`) });
      await row.hover();
      await row.locator('xpath=..').getByRole('button', { name: 'Delete', exact: true }).click();
      await confirm();
      await app.saved(/^Deleted /);
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'detached' });
    };
    const reload = async () => {
      await profile.quiet();
      await page.reload();
      await inView('Night Shift');
    };

    for (const [remove, see] of [
      [fromMenu, app.see2D],
      [fromList, app.seeIn3D],
    ] as const) {
      if (see === app.seeIn3D) {
        await page.keyboard.press('v');
        await see();
      }
      await remove();
      await inView('Night Shift');
      await reload();
      await page.keyboard.press('ControlOrMeta+z');
      await inView(own);
      await app.saved(/^Undone: Deleted a rack$/);
      await page.keyboard.press('Shift+ControlOrMeta+z');
      await inView('Night Shift');
      await app.saved(/^Redone: Deleted a rack$/);
      await reload();
      await app.undo();
      await inView(own);
    }

    // One that was not in view is only back in the list, and that is said too.
    await page.keyboard.press('b');
    await sheet.getByRole('button', { name: /^Night Shift.*module/ }).click();
    await inView('Night Shift');
    await fromList();
    await app.undo();
    assert.equal(await name.textContent(), 'Night Shift');
  },
  'chip',
);
