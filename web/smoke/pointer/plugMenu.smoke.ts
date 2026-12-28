// A click on a plug chooses its cable and a drag pulls it out, on a desk without a rack as on one with a rack, in the
// flat view and in 3D, and Undo puts a moved plug back. 3D takes minutes without a graphics chip.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from '../app.ts';
import { startServer } from '../builtServer.ts';
import { handIn3D, type Seen } from '../hand.ts';
import { FLAT } from '../profile.ts';
import { scenario } from '../scenario.ts';

async function add(page: Page, model: string) {
  await page.locator('header').getByRole('button', { name: 'Add gear or a rack' }).click();
  await page
    .getByTestId('desk-choice')
    .getByRole('button', { name: new RegExp(`^${model}`) })
    .first()
    .click();
  await studio(page).saved(new RegExp(`^Added the ${model}`));
}

/** Cables the jack `out` to the Blackbox, then clicks a plug of the chosen cable, drags it and lets it go beside and on another jack. */
async function inFlatView(page: Page, out: string) {
  const app = studio(page),
    jack = (port: string) => page.locator(`[data-testid=rack2d] [data-testid$="-${port}"]`).first(),
    menu = app.cableMenu.getByRole('button', { name: 'at the end' }),
    held = page.getByText('Click the other jack');
  await page.keyboard.press('c');
  await jack(out).click();
  await jack('audioIn').click();
  // The cable just plugged in is the chosen one, so that this is already the second time it is chosen.
  await menu.waitFor();
  const plug = await app.restingPlace(jack('audioIn'));
  await page.mouse.click(plug.x, plug.y);
  await page.mouse.click(plug.x, plug.y);
  await menu.waitFor();
  assert.equal(await held.count(), 0, 'a click pulled the plug');
  const drag = async (to: Seen) => {
    await page.mouse.move(plug.x, plug.y);
    await page.mouse.down();
    await page.mouse.move(plug.x, plug.y - 120, { steps: 4 });
    await menu.waitFor({ state: 'hidden' });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await held.waitFor({ state: 'hidden' });
  };
  await drag({ x: plug.x, y: plug.y - 120 });
  await menu.waitFor();
  const other = app.gearOnDesk().last().locator('[data-testid$="-clockIn"]').first();
  await drag(await app.restingPlace(other));
  await app.saved(/^Patched .*clock/i);
  await app.undo();
  // Chosen again, as the plug is back where it was.
  await page.mouse.click(plug.x, plug.y);
  await menu.waitFor();
}

/** One end of the desk for 3D: which plug of the cable is in sight there, and the jack it is moved to. */
type End = { out: string; side: 'from' | 'to'; other: string };

/** The same with the plug as 3D shows it. */
async function in3D(page: Page, { side, other }: End) {
  const app = studio(page),
    hand = handIn3D(page),
    menu = page.locator('.rack3d').getByTestId('cable-menu');
  await page.keyboard.press('v');
  await app.seeIn3D();
  await hand.atRest();
  const id = (await hand.report()).lines.at(-1)!.id!,
    ends = async () => JSON.stringify((await hand.report()).lines.find(line => line.id === id)?.ends),
    plug = async () => {
      await hand.atRest();
      return hand.until(() => hand.place('plug', id, side), 'the plug is not in sight');
    },
    before = await ends();
  for (let click = 0; click < 2; click += 1) {
    await hand.click(await plug());
    await menu.waitFor();
    assert.equal(await hand.holding(), false, 'a click pulled the plug');
  }
  const drag = async (to: () => Promise<Seen>) => {
    const at = await plug();
    await hand.pointAt(at);
    await page.mouse.down();
    await hand.pointAt({ x: at.x, y: at.y - 80 });
    await hand.until(hand.holding, 'the drag pulled no plug');
    await hand.pointAt(await to());
    await page.mouse.up();
    await hand.emptied();
  };
  await drag(async () => ({ x: 600, y: 60 }));
  await hand.until(async () => (await ends()) === before, 'the plug let go beside all jacks did not go back');
  await drag(() =>
    hand.until(async () => (await hand.jacks()).find(jack => jack.port === other && jack.at)?.at, `no ${other}`),
  );
  await app.saved(/^Patched/);
  await hand.until(async () => (await ends()) !== before, 'the plug did not move');
  await app.undo();
  await hand.until(async () => (await ends()) === before, 'Undo did not put the plug back');
  await page.keyboard.press('v');
  await page.locator('[data-testid=rack2d] .rack2d-cable').first().waitFor();
}

async function newDeskWithoutRack(page: Page) {
  await page.getByTestId('project-menu').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'New desk…' }).click();
  await page.getByTestId('planning-new').getByText('Without a rack').click();
  await page.getByRole('button', { name: 'Start the new desk' }).click();
  await page.locator('[data-testid=desk-name]').waitFor();
}

/** A module of the rack cabled to a Blackbox beside it, then two devices on a desk without a rack. */
async function onBothDesks(page: Page, url: string, there: (end: End) => Promise<void>) {
  await page.goto(url);
  await studio(page).see2D();
  await add(page, 'Blackbox');
  // In 3D the rack is in front of the camera, and its plug with it.
  await there({ out: 'noiseOut', side: 'from', other: 'envOut' });
  await newDeskWithoutRack(page);
  await add(page, 'TR-1000');
  await add(page, 'Blackbox');
  // In 3D the Blackbox has its back up while the cable is chosen.
  await there({ out: 'bdOut', side: 'to', other: 'clockIn' });
}

scenario('pointer: a plug is clicked and dragged on both kinds of desk', startServer, async (server, newProfile) => {
  const { page } = await newProfile(FLAT);
  await onBothDesks(page, server.url, ({ out }) => inFlatView(page, out));
});

scenario(
  'pointer: a plug is clicked and dragged in 3D on both kinds of desk',
  startServer,
  async (server, newProfile) => {
    const { page } = await newProfile(
      { view: '2D', sharpness3D: 'lighter' },
      { viewport: { width: 1200, height: 800 } },
    );
    await onBothDesks(page, server.url, async end => {
      await inFlatView(page, end.out);
      await in3D(page, end);
    });
  },
  'only chip',
);
