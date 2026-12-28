// A cable is chosen with the pointer from the whole desk, where it is thin and others pass close by, as from the rack.
import assert from 'node:assert/strict';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D } from '../hand.ts';
import { scenario } from '../scenario.ts';

// One that hangs past the case before the cable holder, two that the cables of the desk pass, two among the rest.
const CABLES = ['c19', 'c1', 'c8', 'c7', 'c14'];

scenario(
  'pointer: a click chooses a cable from the whole desk as from the rack',
  startServer,
  async (server, newProfile) => {
    const { page } = await newProfile(),
      hand = handIn3D(page);
    await page.goto(server.url);
    await studio(page).seeIn3D();
    await hand.atRest();

    // 0 goes to and fro between the rack and the desk: twice is the whole desk, once more the rack.
    for (const [view, presses] of [
      ['desk', 2],
      ['rack', 1],
    ] as const) {
      for (let press = 0; press < presses; press += 1) await page.keyboard.press('0');
      await hand.atRest();
      const missed: string[] = [];
      for (const cable of CABLES) {
        await hand.click(await hand.until(() => hand.place('cable', cable), `${cable} is not in sight`));
        await hand.atRest();
        const { menuCableId } = await page.evaluate(() =>
          (
            window as unknown as { __stellwerkTest: { studio(): { menuCableId: string | null } } }
          ).__stellwerkTest.studio(),
        );
        if (menuCableId !== cable) missed.push(cable);
        await page.keyboard.press('Escape');
        await hand.atRest();
      }
      assert.deepEqual(missed, [], `not chosen by a click from the ${view}: ${missed.join(', ')}`);
    }
  },
  // The whole studio around this rack is drawn a quarter of an hour in software; the pick rules have their unit tests.
  'only chip',
);
