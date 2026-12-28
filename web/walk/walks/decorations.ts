import sharp from 'sharp';
import { prepare, scene } from '../scene.ts';
import type { Visitor } from '../visitor.ts';
import type { Walk } from '../walk.ts';

/** A sliver of a case's edge behind a leaf is no fault. */
const SLIVER = 0.01;

const raw = (picture: string) => sharp(Buffer.from(picture, 'base64')).removeAlpha().raw().toBuffer();

/** The share of the racks and devices in view that a plant, a lamp or the like stands before. */
async function hidden({ page }: Visitor) {
  const pictures = await scene(page).withAndWithoutDecorations(),
    [whole, bare, empty] = await Promise.all([pictures.whole, pictures.bare, pictures.empty].map(raw));
  const apart = (one: Buffer, other: Buffer, at: number) =>
    Math.abs(one[at]! - other[at]!) + Math.abs(one[at + 1]! - other[at + 1]!) + Math.abs(one[at + 2]! - other[at + 2]!);
  let things = 0,
    behind = 0;
  for (let at = 0; at < whole!.length; at += 3) {
    if (apart(bare!, empty!, at) <= 30) continue;
    things++;
    if (apart(whole!, bare!, at) > 60) behind++;
  }
  return behind / things;
}

/** The app puts no decoration before a rack or a device, however full the desk gets. */
export const decorations: Walk = {
  about: 'Decorations on a full desk',
  async walk({ visit, check }) {
    const visitor = await visit({ prepare }),
      { page, app, hand, reload } = visitor;
    for (const device of ['BeatStep Pro', 'Octatrack', 'Digitakt']) {
      await page.keyboard.press('Shift+A');
      await page.getByPlaceholder('Name or maker').fill(device);
      await page
        .getByTestId('desk-choice')
        .getByRole('button', { name: new RegExp(device) })
        .first()
        .click();
      await app.saved(/^Added the /);
      await hand.atRest();
      await reload();
      const share = await hidden(visitor);
      check(share < SLIVER, 'no decoration stands before a rack or a device', { device, share });
      await visitor.keep(device.replaceAll(' ', '-'));
    }
  },
};
