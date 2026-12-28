import { cableCount } from '../standing.ts';
import type { Walk } from '../walk.ts';

/** The flat view shows the speakers when a cable needs them. */
export const speakers: Walk = {
  about: 'Speakers in the flat view',
  async walk({ visit, check }) {
    const visitor = await visit(),
      { page, app, hand } = visitor,
      shown = page.getByTestId('rack2d').locator('[data-testid^="rack-port-speakers-"]');
    /** Both are there, clear of the bar at the top and inside the window. */
    const bothNow = async () => {
      await shown
        .nth(1)
        .waitFor({ timeout: 20_000 })
        .catch(() => {});
      const { width } = page.viewportSize()!,
        boxes = await Promise.all((await shown.all()).map(jack => jack.boundingBox()));
      return boxes.length >= 2 && boxes.every(box => box && box.y > 50 && box.x > 0 && box.x + box.width < width);
    };
    /** The view glides to where it shows them. */
    const both = async () => {
      for (let look = 0; look < 20; look++) {
        if (await bothNow()) return true;
        await page.waitForTimeout(250);
      }
      return false;
    };
    const cables = await cableCount(visitor);
    await app.changeTo2D();
    await hand.atRest();
    const jack = (name: string) => page.getByTestId('rack2d').getByTestId(`rack-port-${name}`).first(),
      putBack = page.getByText('Put back', { exact: true });
    await hand.takeCable();
    await putBack.waitFor();
    await app.press(jack('maths-out3'));
    await page.getByText('Click the other jack').waitFor();
    // The view stays still with a cable in hand, so the speakers may lie outside until one asks for all of it.
    await jack('speakers-left').waitFor({ state: 'attached' });
    const zoom = page.getByRole('navigation', { name: 'Zoom' });
    await zoom.getByRole('button', { name: 'Fit' }).click();
    check(await both(), 'Fit shows the speakers while a cable is in hand');
    for (let step = 0; step < 6 && !(await both()); step++)
      await zoom.getByRole('button', { name: 'Zoom out' }).click();
    await app.press(jack('speakers-left'));
    await putBack.waitFor({ state: 'hidden' });
    check(await both(), 'the flat view shows both speakers once a cable is in one');
    await visitor.keep('flat');
    await page.keyboard.press('v');
    await app.seeIn3D();
    await hand.atRest();
    check((await cableCount(visitor)) === cables + 1, 'a cable goes into a speaker');
    await page.keyboard.press('v');
    await app.see2D();
    await app.seeAllLoaded();
    await page.waitForTimeout(1500);
    await page.reload();
    await app.see2D();
    check(await both(), 'both speakers are in the flat view after a reload');
  },
};
