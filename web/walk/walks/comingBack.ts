import { changed, standing } from '../standing.ts';
import type { Walk } from '../walk.ts';

/** What was made with the page of yesterday is there, unchanged, with the page of today. */
export const comingBack: Walk = {
  about: 'Coming back after an update',
  async walk({ visit, check, serve }) {
    serve('before');
    const visitor = await visit(),
      { page, app, hand, stepBack, reload } = visitor;
    await page.keyboard.press('Shift+A');
    const choice = page.getByTestId('desk-choice');
    await page.getByPlaceholder('Name or maker').fill('beatstep');
    await choice
      .getByRole('button', { name: /BeatStep Pro/ })
      .first()
      .click();
    await app.saved(/^Added the BeatStep Pro/);
    await stepBack();
    // It fits itself anew on opening, so both are looked at after one.
    await reload();
    await stepBack();
    const before = await standing(visitor);
    await visitor.keep('before');
    serve('now');
    await reload();
    await stepBack();
    await visitor.keep('after');
    const elsewhere = changed(before, await standing(visitor));
    check(
      !elsewhere.length,
      'rack, devices and cables stand where they stood before the update',
      elsewhere.slice(0, 8),
    );
    check(
      await page.getByRole('button', { name: /^Gear/ }).getByText('2').count(),
      'both devices are in the bar after the update',
    );
    check(
      !(await page.getByRole('complementary', { name: 'Welcome' }).count()),
      'who was here before is not welcomed again',
    );
    await hand.atRest();
  },
};
