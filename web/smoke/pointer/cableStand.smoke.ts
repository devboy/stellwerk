// The cable holder is stood on the desk and hung up again by the pointer, in 3D.
import assert from 'node:assert/strict';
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
    // It is put down at the first spot around there where the hand names nothing in the way.
    const refused = page.getByText(/^(Too close to|The desk does not reach)/).first();
    let spot: Seen | undefined;
    for (const dy of [0, 25, -25, 50])
      for (const dx of [-25, -50, -80, 15, -120]) {
        if (spot) break;
        const at = { x: held.x + dx, y: held.y + dy };
        await hand.pointAt(at);
        if (
          !(await refused.waitFor({ timeout: 1000 }).then(
            () => true,
            () => false,
          ))
        )
          spot = at;
      }
    assert.ok(spot, 'the stand fits nowhere around where it was taken');
    await hand.click(spot);
    await moved.waitFor();

    await hand.atRest();
    await hand.click(await hand.until(() => hand.place('holder', COLOR), 'no cable of the holder is in sight'));
    await hand.until(async () => (await hand.report()).holding, 'the click on a cable of the stand took none');
    await page.keyboard.press('Escape');
    await hand.emptied();

    await choose();
    await press('Hang on the rack', /^Hung the cable holder on the rack/);
  },
);
