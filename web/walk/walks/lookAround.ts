import { brightness, difference } from '../pictures.ts';
import type { Walk } from '../walk.ts';

/** Going close, choosing, following the signal, and finding everything as it was afterwards. */
export const lookAround: Walk = {
  about: 'Looking around',
  async walk({ visit, check }) {
    const visitor = await visit(),
      { page, hand, stepBack, state } = visitor;
    await stepBack();
    const whole = await visitor.keep('whole');

    await page.mouse.move(640, 400);
    await page.mouse.wheel(0, -500);
    await hand.atRest();
    check((await difference(whole, await visitor.keep('closer'))) > 0.1, 'the wheel comes closer');
    await stepBack();

    // No cable hangs over Pressure Points, and no jack lies under the middle of that cable.
    const module = await hand.until(() => hand.place('module', 'press'), 'Pressure Points is not in sight');
    await page.mouse.dblclick(module.x, module.y);
    await hand.atRest();
    check((await state()).focusedId, 'a double-click looks closely at a module');
    await visitor.keep('module');
    await stepBack();

    const cable = await hand.until(() => hand.place('cable', 'c19'), 'the cable is not in sight');
    await hand.click(cable);
    await hand.atRest();
    check((await state()).menuCableId, 'a click on a cable chooses it');
    await stepBack();

    const before = await visitor.keep('before-the-flow');
    await page.keyboard.press('x');
    await page.getByRole('button', { name: /Follow the signal/ }).waitFor();
    // The light along the cables never stands still.
    await page.waitForTimeout(2500);
    await visitor.keep('flow');
    await stepBack();
    const after = await visitor.keep('after-the-flow');
    check(
      Math.abs((await brightness(before)) - (await brightness(after))) < 1.5 &&
        (await difference(before, after)) < 0.03,
      'the studio is as bright after the signal flow as before',
    );

    await page.keyboard.press('t');
    const guide = page.getByTestId('planning-guide');
    for (const step of [1, 2, 3]) {
      await guide.getByText(new RegExp(`^${step} of `)).waitFor();
      await hand.atRest();
      await visitor.keep(`guide-${step}`);
      await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.press('Escape');
    await guide.waitFor({ state: 'detached' });
  },
};
