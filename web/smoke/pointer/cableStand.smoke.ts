// The cable holder is stood on the desk and hung up again by the pointer, in 3D.
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D, type Seen } from '../hand.ts';
import { scenario } from '../scenario.ts';

/** A cable of the holder, to be found wherever the holder is. */
const COLOR = '#e7bb68';

scenario(
  'pointer: the holder is moved by its steel, and still gives out cables',
  startServer,
  async (server, newProfile) => {
    const { page } = await newProfile(),
      app = studio(page),
      hand = handIn3D(page),
      menu = page.getByRole('group', { name: 'Cable holder' });
    await page.goto(server.url);
    await app.seeIn3D();
    await hand.atRest();

    /** Clicks a bare end of the steel: the rack may hide one of them. */
    const choose = async () => {
      await page.keyboard.press('Escape');
      await hand.atRest();
      for (const end of ['start', 'end']) {
        const at = await hand.place('steel', end);
        if (!at) continue;
        await hand.click(at);
        if (
          await menu.waitFor({ timeout: 5000 }).then(
            () => true,
            () => false,
          )
        )
          return at;
      }
      throw new Error('a click on the steel does not choose the holder');
    };
    const press = async (name: string, done: RegExp) => {
      await menu.getByRole('button', { name }).click();
      await app.saved(done);
    };

    await choose();
    await press('Stand on the desk', /^Stood the cable holder on the desk/);

    await choose();
    // The hand is carried as far as the pointer goes over the desk, so it starts low in front, left of the rack.
    const held: Seen = { x: 150, y: 480 },
      moved = page
        .locator('.notice-place')
        .getByText(/^Moved the Cable holder/)
        .first();
    await hand.pointAt(held);
    await page.keyboard.press('g');
    await hand.pointAt({ x: held.x + 1, y: held.y });
    // Some spots around there are taken: the hand says where a click puts it down.
    const fits = page.getByText('Click puts it down');
    for (const [dx, dy] of [
      [20, -40],
      [20, -60],
      [40, -40],
      [0, -60],
    ] as const) {
      await hand.pointAt({ x: held.x + dx, y: held.y + dy });
      if (
        await fits.waitFor({ timeout: 3000 }).then(
          () => true,
          () => false,
        )
      )
        break;
    }
    await fits.waitFor();
    await page.mouse.down();
    await page.mouse.up();
    await moved.waitFor();
    await page.getByText('in the hand').waitFor({ state: 'hidden' });

    // Still chosen, the stand wears its grip over the cables.
    await page.keyboard.press('Escape');
    await hand.atRest();
    await hand.click(await hand.until(() => hand.place('holder', COLOR), 'no cable of the holder is in sight'));
    await hand.until(async () => (await hand.report()).holding, 'the click on a cable of the stand took none');
    await page.keyboard.press('Escape');
    await hand.emptied();

    await choose();
    await press('Hang on the rack', /^Hung the cable holder on the rack/);
  },
);
