import { difference } from '../pictures.ts';
import { changed, standing } from '../standing.ts';
import type { Visitor } from '../visitor.ts';
import type { Walk } from '../walk.ts';

const SYNTHS = 'Vile Tensor Synths',
  DRUMS = 'Vile Tensor Drums';

/** Goes to a rack by its name in the bar, or by the menu of racks, and looks once all is still. */
async function goTo(visitor: Visitor, rack: string) {
  const { page, hand } = visitor,
    named = page.getByRole('button', { name: rack, exact: true });
  if (await named.count()) await named.first().click();
  else {
    await page.getByTestId('rack-menu').getByRole('button').first().click();
    const other = page.getByRole('menuitem', { name: rack });
    if (await other.count()) await other.first().click();
    else await page.keyboard.press('Escape');
  }
  await page.mouse.move(2, 500);
  await hand.atRest();
  return { picture: await visitor.keep(rack.replaceAll(' ', '-')), stands: await standing(visitor) };
}

/** Switching between racks and desks moves nothing, hangs nothing anew, and looks the same each time. */
export const twoRacks: Walk = {
  about: 'Two racks on a desk',
  async walk({ visit, check }) {
    const visitor = await visit({ hash: '#example=vile-tensor' }),
      { page, hand, reload } = visitor;
    const drums = await goTo(visitor, DRUMS),
      synths = await goTo(visitor, SYNTHS);
    check((await difference(drums.picture, synths.picture)) > 0.03, 'the camera goes to the chosen rack');
    const { hung } = await hand.report();
    for (let round = 0; round < 3; round++)
      for (const [name, first] of [
        [DRUMS, drums],
        [SYNTHS, synths],
      ] as const) {
        const now = await goTo(visitor, name);
        const elsewhere = changed(first.stands, now.stands);
        check(!elsewhere.length, 'switching racks moves nothing', elsewhere.slice(0, 5));
        check(
          (await difference(first.picture, now.picture)) < 0.004,
          'a rack looks the same each time one comes to it',
        );
      }
    check((await hand.report()).hung === hung, 'switching racks hangs no cable anew');

    const night = await goTo(visitor, 'Night Shift');
    await reload();
    await page.mouse.move(2, 500);
    await hand.atRest();
    const again = changed(night.stands, await standing(visitor));
    check(!again.length, 'another desk stands after switching as it does after a reload', again.slice(0, 5));
    const back = changed(synths.stands, (await goTo(visitor, SYNTHS)).stands);
    check(!back.length, 'a desk is the same when one comes back to it', back.slice(0, 5));
  },
};
