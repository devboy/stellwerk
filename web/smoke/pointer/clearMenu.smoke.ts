// The menu of a cable leaves both of its plugs to be seen: once the backs of the devices are up, and with its field open.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D, type Seen } from '../hand.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

/** Of the example with two racks and four devices. */
const DESK = '#example=vile-tensor',
  CABLES = {
    'within the rack': 'synths-cable-49',
    'from the rack to a device': 'desk-cable-5',
    'from device to device': 'desk-cable-7',
    'from rack to rack': 'desk-cable-12',
  };
/** About the size a plug is drawn at from its middle. */
const PLUG_PX = 10;

scenario('pointer: in 2D the menu of a cable covers neither plug', startServer, async (server, newProfile) => {
  const { page, quiet } = await newProfile(FLAT);
  await page.goto(server.url + DESK);
  await studio(page).see2D();
  await quiet();
  const plug = (cable: string) => page.locator(`.rack2d-plug[data-cable-id="${cable}"][data-side="from"]`).first();
  for (const [what, cable] of Object.entries(CABLES)) await staysClear(page, cable, what, () => plug(cable).click());

  // The same with a plug of the cable close to each edge of the window.
  const cable = CABLES['from device to device'],
    { width, height } = page.viewportSize()!;
  for (const [edge, x, y] of [
    ['left', 60, height / 2],
    ['right', width - 60, height / 2],
    ['top', width / 2, 130],
    ['bottom', width / 2, height - 130],
  ] as const) {
    const { x: left, y: top } = await studio(page).restingPlace(plug(cable));
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(left - x, top - y);
    await studio(page).restingPlace(plug(cable));
    await staysClear(page, cable, `at the ${edge} edge`, () => plug(cable).click());
  }
});

scenario(
  'pointer: in 3D the menu of a cable covers neither plug',
  startServer,
  async (server, newProfile) => {
    const { page } = await newProfile({ animations: true }),
      hand = handIn3D(page);
    await page.goto(server.url + DESK);
    await studio(page).seeIn3D();
    for (const closer of [0, 6]) {
      await page.keyboard.press('0');
      await hand.atRest();
      await page.mouse.move(700, 470);
      for (let turn = 0; turn < closer; turn += 1) await page.mouse.wheel(0, -120);
      await hand.atRest();
      for (const [what, cable] of Object.entries(CABLES)) {
        const at = await hand.place('cable', cable);
        // From close by, some of them are out of the picture.
        if (at || !closer) await staysClear(page, cable, what, () => hand.click(at!), hand.atRest);
      }
    }
  },
  // The whole desk takes minutes a picture in software; the rule itself has its unit tests.
  'only chip',
);

/** Opens the menu of a cable, lets everything come to rest and opens the field in it, then looks where the plugs are. */
async function staysClear(
  page: Page,
  cable: string,
  what: string,
  open: () => Promise<void>,
  rest: () => Promise<unknown> = async () => {},
) {
  const menu = page.locator('.floating--menu').filter({ visible: true });
  await open();
  await menu.getByTestId('cable-menu').waitFor();
  const opened = (await menu.boundingBox())!;
  await rest();
  await page.keyboard.press('s');
  await menu.getByRole('combobox', { name: 'Tag' }).waitFor();
  const box = (await menu.boundingBox())!;
  assert.deepEqual([box.x, box.y], [opened.x, opened.y], `the menu of the cable ${what} moved`);
  const plugs = await page.evaluate(id => {
    const { place } = (
      window as unknown as { __stellwerkTest: { studio(): { place(...of: string[]): Seen | null } } }
    ).__stellwerkTest.studio();
    return ['from', 'to'].map(side => place('plug', id, side));
  }, cable);
  assert.ok(plugs.some(Boolean), `the cable ${what} is out of the picture`);
  for (const plug of plugs)
    assert.ok(
      !plug ||
        plug.x < box.x - PLUG_PX ||
        plug.x > box.x + box.width + PLUG_PX ||
        plug.y < box.y - PLUG_PX ||
        plug.y > box.y + box.height + PLUG_PX,
      `the menu of the cable ${what} covers a plug: ${JSON.stringify({ plug, box })}`,
    );
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
  await rest();
}
