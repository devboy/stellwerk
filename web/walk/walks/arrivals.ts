import { apart } from '../../smoke/hand.ts';
import { scene, prepare } from '../scene.ts';
import type { Walk } from '../walk.ts';

/** What is put on the desk stands where the + was, beside all that is there. */
export const arrivals: Walk = {
  about: 'Something new on the desk',
  async walk({ visit, check }) {
    for (const what of ['rack', 'device'] as const) {
      const visitor = await visit({ prepare }),
        { page, hand } = visitor,
        choice = page.getByTestId('desk-choice');
      const plus = await hand.until(() => scene(page).plus(), 'the + is not on the desk'),
        before = (await hand.jacks()).filter(({ thing }) => thing !== 'speakers');
      await hand.click(plus.at);
      await choice.waitFor();
      if (what === 'rack') {
        await choice.getByRole('button', { name: /^New rack…/ }).click();
        await page
          .getByRole('button', { name: /^(Put it on the desk|Create)/ })
          .first()
          .click();
      } else {
        await page.getByPlaceholder('Name or maker').fill('beatstep');
        await choice
          .getByRole('button', { name: /BeatStep Pro/ })
          .first()
          .click();
      }
      await visitor.app.saved(/./);
      await hand.atRest();
      await visitor.keep(what);
      const after = await hand.jacks();
      // By place: with a second rack on the desk a jack's name says which rack it is of.
      const moved = before.filter(jack => !after.some(({ world }) => apart(world, jack.world) < 2));
      check(!moved.length, `a new ${what} moves nothing that is there`, moved.slice(0, 4));
      const seen = after.filter(({ thing, at }) => thing === 'tr-1000' && at).length;
      check(
        seen > after.filter(({ thing }) => thing === 'tr-1000').length / 2,
        `a new ${what} is shown with its neighbour`,
      );
      const arrived = after.filter(
        ({ thing, world }) => thing !== 'speakers' && !before.some(jack => apart(jack.world, world) < 2),
      );
      if (what === 'device')
        check(
          arrived.some(({ world }) => Math.abs(world[0]! - plus.world[0]!) < 350),
          'a new device stands where the + was',
        );
      await visitor.close();
    }

    const visitor = await visit(),
      { page, hand } = visitor;
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('menuitem', { name: /New desk/ }).click();
    await page.getByRole('button', { name: 'Start the new desk' }).click();
    await hand.until(
      async () => !(await hand.jacks()).some(({ thing }) => thing === 'tr-1000'),
      'the new desk is not there',
    );
    await visitor.keep('new-desk');
    await page.locator('.notice-place').getByRole('button', { name: 'Undo' }).click();
    await hand.until(
      async () => (await hand.jacks()).some(({ thing }) => thing === 'tr-1000'),
      'the notice of a new desk does not lead back',
    );
    check(
      (await page.getByTestId('rack-menu').innerText()).startsWith('Night Shift'),
      'the notice of a new desk leads back to the one before',
    );
  },
};
