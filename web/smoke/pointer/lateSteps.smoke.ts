// A window that was open while another one added a module or a device takes that back with Undo, also where the other
// one was slow to keep the step, so that this one first read the rack without it.
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { scenario } from '../scenario.ts';

/** From now on whatever this window keeps in the browser is kept late, as on a busy computer. */
const keepLate = (page: Page) =>
  page.evaluate(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (...asked) => {
      const request = open(...asked);
      Object.defineProperty(request, 'onsuccess', {
        set: (then: (event: Event) => void) =>
          request.addEventListener('success', event => setTimeout(() => then.call(request, event), 1500)),
      });
      return request;
    };
  });

scenario(
  'pointer: Undo takes back what another window added',
  startServer,
  async (server, newProfile) => {
    const profile = await newProfile({ view: '2D' }),
      { page } = profile;
    await page.goto(server.url);
    await studio(page).see2D();
    const second = await page.context().newPage(),
      modules = second.locator('[data-testid=rack2d] .rack2d-module'),
      gear = second.locator('[data-testid=rack2d] [data-thing-kind="gear"]');
    await second.goto(server.url);
    await studio(second).see2D();
    await keepLate(page);

    for (const [shown, add] of [
      [modules, () => studio(page).addModule('Steppy')],
      [
        gear,
        async () => {
          await page.keyboard.press('Shift+A');
          await page
            .getByTestId('desk-choice')
            .getByRole('button', { name: /^Blackbox/ })
            .click();
          await studio(page).saved(/^Added the Blackbox/);
        },
      ],
    ] as const) {
      await second.bringToFront();
      const before = await shown.count();
      await page.bringToFront();
      await add();
      await second.bringToFront();
      await shown.nth(before).waitFor();
      // The other window has kept its step by now.
      await second.waitForTimeout(5000);
      await studio(second).undo();
      await shown.nth(before).waitFor({ state: 'detached' });
    }
  },
  'chip',
);
