import { cableCount, looseCables } from '../standing.ts';
import type { Walk } from '../walk.ts';

/** A module picked up in the flat view while 3D is still loading is there in 3D, with its cables. */
export const earlyPickUp: Walk = {
  about: 'Picking up a module before 3D is there',
  async walk({ visit, check }) {
    const visitor = await visit({ preferences: { view: '2D' }, flat: true }),
      { page, app, hand } = visitor;
    await app.press(page.locator('.rack2d-module[data-instance-id="grit"] .rack2d-title-strip'));
    await page.keyboard.press('g');
    await page.locator('.rack2d-module[data-held]').waitFor();
    await page.keyboard.press('v');
    await app.seeIn3D();
    await hand.until(async () => (await hand.jacks()).some(({ thing }) => thing === 'grit'), 'the module is not in 3D');
    const nowhere = async () => [
      ...(await hand.jacks()).filter(({ world }) => !world.every(Number.isFinite)),
      ...(await hand.report()).lines.filter(({ ends }) => !ends.flat().every(Number.isFinite)),
    ];
    check(!(await nowhere()).length, 'a module picked up early has a place in 3D', await nowhere());
    const cables = await cableCount(visitor);
    await page.mouse.move(600, 400, { steps: 5 });
    await page.mouse.move(750, 420, { steps: 5 });
    await visitor.keep('in-hand');
    await page.keyboard.press('Escape');
    await hand.atRest();
    check(!(await looseCables(visitor)).length, 'a module put back has its cables in their jacks');
    check((await cableCount(visitor)) === cables, 'a module put back has all of its cables');
  },
};
