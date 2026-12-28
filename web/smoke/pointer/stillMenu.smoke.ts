// The menu of a cable stands where it opened while the pointer goes over everything else and while one works in it.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D, type Seen } from '../hand.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

const CABLE = 'desk-cable-1';

scenario('pointer: in 2D the menu of a cable stands still', startServer, async (server, newProfile) => {
  const { page } = await newProfile({ ...FLAT, animations: true }),
    app = studio(page);
  // High enough for the menu to grow where it stands.
  await page.setViewportSize({ width: 1440, height: 1300 });
  await page.goto(server.url);
  await app.see2D();
  await page.locator(`.rack2d-plug[data-cable-id="${CABLE}"][data-side="to"]`).first().click();
  const things = await page.locator('.rack2d-module, .rack2d [data-thing-kind="gear"]').evaluateAll(all =>
    all.map(thing => {
      const { x, y, width, height } = thing.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }),
  );
  await standsStill(page, '.rack2d', things);
  assert.equal(await page.locator('.rack2d [data-pointed]').count(), 0, 'something answers the pointer');
});

scenario(
  'pointer: in 3D the menu of a cable stands still',
  startServer,
  async (server, newProfile) => {
    const { page } = await newProfile({ animations: true }),
      hand = handIn3D(page);
    await page.goto(server.url);
    await studio(page).seeIn3D();
    await page.keyboard.press('0');
    await hand.atRest();
    const jacks = (await hand.jacks()).flatMap(({ at }) => at ?? []);
    await hand.click(await hand.until(() => hand.place('cable', CABLE), `${CABLE} is not in sight`));
    await standsStill(
      page,
      '.rack3d',
      jacks.filter((_, index) => index % 5 === 0),
    );
  },
  // Each move of the pointer takes seconds in software; where the menu goes has its unit tests.
  'only chip',
);

/** Opens the field of the menu, leads the pointer over `places` and adds a tag. The box may grow, but its corner stays. */
async function standsStill(page: Page, view: string, places: Seen[]) {
  const menu = page.locator(`${view} .floating--menu`);
  await menu.getByTestId('cable-menu').waitFor();
  const seen = await menu.evaluateHandle(element => {
    const corners = new Set<string>();
    const look = () => {
      const { left, top } = element.getBoundingClientRect(),
        open = element.isConnected && getComputedStyle(element).visibility === 'visible';
      corners.add(open ? `${Math.round(left)}, ${Math.round(top)}` : 'closed');
      requestAnimationFrame(look);
    };
    look();
    return corners;
  });
  assert.ok(places.length > 5, 'nothing to lead the pointer over');
  for (const { x, y } of places) await page.mouse.move(x, y, { steps: 3 });
  await page.keyboard.press('s');
  await menu.getByRole('combobox', { name: 'Tag' }).fill('Still');
  await page.keyboard.press('Enter');
  await menu.getByRole('button', { name: 'Remove Still' }).waitFor();
  await studio(page).saved(/./);
  assert.equal((await seen.evaluate(corners => [...corners])).length, 1, 'the menu did not stay where it opened');
}
