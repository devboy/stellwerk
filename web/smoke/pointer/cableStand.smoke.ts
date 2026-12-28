// The cable holder is stood on the desk and hung up again by the pointer, in 3D.
import type { Locator } from 'playwright-core';
import { studio } from '../app.ts';
import { startSmallServer } from '../builtServer.ts';
import { handIn3D, type Seen } from '../hand.ts';
import { scenario } from '../scenario.ts';

/** A cable of the holder, to be found wherever the holder is. */
const COLOR = '#e7bb68';

scenario(
  'pointer: the holder is moved by its steel, and still gives out cables',
  startSmallServer,
  async (server, newProfile) => {
    const { page } = await newProfile(),
      app = studio(page),
      hand = handIn3D(page),
      menu = page.getByRole('group', { name: 'Cable holder' });
    await page.goto(server.url);
    await app.seeIn3D();
    await hand.atRest();

    // Every move of the pointer is a frame, which takes seconds where 3D is drawn in software: the pointer jumps, and the
    // picture is waited for only where its places are read.
    const mouse = page.mouse,
      happens = (what: Locator, timeout: number) =>
        what.waitFor({ timeout }).then(
          () => true,
          () => false,
        );
    /** Clicks a bare end of the steel: the rack may hide one of them. */
    const choose = async () => {
      for (const end of ['start', 'end']) {
        const at = await hand.place('steel', end);
        if (!at) continue;
        await mouse.click(at.x, at.y);
        if (await happens(menu, 20_000)) return;
      }
      throw new Error('a click on the steel does not choose the holder');
    };
    const press = async (name: string, done: RegExp) => {
      await menu.getByRole('button', { name }).click();
      await app.saved(done);
    };

    await choose();
    await press('Stand on the desk', /^Stood the cable holder on the desk/);

    // The hand is carried as far as the pointer goes over the desk, so it starts low in front, left of the rack. Some
    // spots around there are taken: the hand says where a click puts it down.
    const held: Seen = { x: 150, y: 480 };
    await mouse.move(held.x, held.y);
    await page.keyboard.press('g');
    await mouse.move(held.x + 1, held.y);
    const fits = page.getByText('Click puts it down');
    for (const [dx, dy] of [
      [20, -40],
      [20, -60],
      [40, -40],
      [0, -60],
    ] as const) {
      await mouse.move(held.x + dx, held.y + dy);
      if (await happens(fits, 5000)) break;
    }
    await fits.waitFor();
    await mouse.down();
    await mouse.up();
    await app.saved(/^Moved the Cable holder/);

    // Still chosen, the stand wears its grip over the cables.
    await page.keyboard.press('Escape');
    await hand.atRest();
    const cable = await hand.until(() => hand.place('holder', COLOR), 'no cable of the holder is in sight');
    await mouse.click(cable.x, cable.y);
    await hand.until(async () => (await hand.report()).holding, 'the click on a cable of the stand took none');
    await page.keyboard.press('Escape');
    await hand.emptied();

    await hand.atRest();
    await choose();
    await press('Hang on the rack', /^Hung the cable holder on the rack/);
  },
);
