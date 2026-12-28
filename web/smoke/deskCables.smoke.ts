// Patching between the rack and a device on the desk, in 3D, with the built program: `make build VITE_TEST_HOOKS=1`.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from './app.ts';
import { startEarlierServer, type BuiltServer } from './builtServer.ts';
import { apart, endsAt, handIn3D, PLUG_MM, STEPS, type World } from './hand.ts';
import { scenario } from './scenario.ts';

/** What of the app may hold a back up, for the report of a back that stayed up. */
const holdingUp = (page: Page) =>
  page.evaluate(() => {
    const { hand, selection, part, sheet, menuCableId } = (
      window as unknown as { __stellwerkTest: { studio(): Record<string, unknown> } }
    ).__stellwerkTest.studio();
    return JSON.stringify({ hand, selection, part, sheet, menuCableId });
  });

/** A small rack with a BeatStep Pro beside it, in 3D and wholly in view, and one free jack of the device. */
async function rackAndDevice(server: BuiltServer, page: Page) {
  const app = studio(page),
    hand = handIn3D(page);
  await page.goto(server.url);
  await app.see2D();
  await app.putOnDesk('BeatStep Pro');
  await page.keyboard.press('v');
  await app.seeIn3D();
  // How 3D opens depends on whether it was built before the device came: ask for the whole desk, as one does by the key
  // that goes from the desk to the rack and back.
  await page.keyboard.press('0');
  await page.keyboard.press('0');

  // The device's own jacks: not of a module of the rack, and not the speakers'.
  const { thing, port } = await hand.until(
    async () => (await hand.jacks()).find(jack => /^(cv|gate|clock|drum)/i.test(jack.port) && jack.thing.length > 20),
    'no device jacks',
  );
  await hand.until(
    async () =>
      (await hand.jacks()).every(
        jack => jack.thing !== thing || (jack.at && jack.at.x < page.viewportSize()!.width - 20),
      ),
    'the whole device is not in view',
  );
  /** Where the jack of the device rests, and where it is seen, once nothing at all moves. */
  const restingJack = async () => {
    await hand.atRest();
    return hand.settled(thing, port, 'the jack of the device is not in sight');
  };
  let resting = await restingJack();

  /** Points at the device until its back stands, and says where the jack is then. */
  async function raise() {
    // Where it is seen now, with the cable in the hand: the view may have moved since the desk was at rest.
    const aimed = (await hand.settled(thing, port, 'the jack of the device is not in sight')).at;
    await page.mouse.move(aimed.x, aimed.y + 24, { steps: STEPS });
    let last = 'never looked at';
    return hand
      .settled(
        thing,
        port,
        () => `the back did not rise; pointed below ${aimed.x.toFixed()},${aimed.y.toFixed()}, ${last}`,
        world => {
          last = `the jack has moved ${apart(world, resting.world).toFixed(1)} mm`;
          return apart(world, resting.world) > 10;
        },
      )
      .catch(async (error: Error) => {
        const { atRest, backsStill } = await hand.report(),
          seen = (await hand.jack(thing, port))?.at;
        error.message += `; now seen at ${seen ? `${seen.x.toFixed()},${seen.y.toFixed()}` : 'no place in sight'}, at rest ${atRest}, backs still ${backsStill}`;
        throw error;
      });
  }
  /** Looks away, so that the back folds down again, and the end in it with it. */
  async function fold() {
    await page.mouse.move(20, 300, { steps: STEPS });
    let off = Infinity,
      seen = '';
    await hand.until(
      async () => {
        seen = `at rest ${(await hand.report()).atRest}, ${await holdingUp(page)}`;
        return (off = apart((await hand.jack(thing, port))!.world, resting.world)) < 1;
      },
      () => `the back did not fold: the jack is ${off.toFixed(1)} mm from where it rested, ${seen}`,
    );
    await hand.until(() => hand.cableAt(resting.world), 'the end did not fold with its jack');
  }

  return {
    app,
    hand,
    raise,
    fold,
    /** The first free jacks of the rack that are in sight. */
    rackJacks: (await hand.jacks()).filter(jack => ['pam', 'metro', 'maths'].includes(jack.thing) && jack.at),
    deviceJack: () => hand.jack(thing, port),
    rest: async () => void (resting = await restingJack()),
  };
}

/** The cable just plugged in becomes the chosen one once it is saved, and holds its back up until it is not. */
async function letGo(page: Page, whileChosen: () => Promise<void> = async () => {}) {
  const unplug = page.getByRole('button', { name: 'at the end' });
  await unplug.waitFor();
  await whileChosen();
  await page.keyboard.press('Escape');
  await unplug.waitFor({ state: 'hidden' });
}

scenario('desk cables, from the device to the rack', startEarlierServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' }),
    { app, hand, raise, fold, rackJacks, deviceJack, rest } = await rackAndDevice(server, page),
    { thing, port } = rackJacks[0]!;
  await hand.takeCable();
  await hand.click((await raise()).at);
  // The cable runs from the jack one clicked to the pointer.
  const target = await hand.settled(thing, port);
  await hand.pointAt(target.at);
  const carried = await hand.until(async () => {
    const line = await hand.cableInHand();
    return line && endsAt(line, (await deviceJack())!.world) ? line : null;
  }, 'no cable from the jack to the pointer');
  assert.ok(apart(carried.ends[0], carried.ends[1]) > PLUG_MM, 'the cable has no length');
  await hand.click(target.at);
  await hand.emptied();
  await hand.until(() => hand.cableAt(target.world), 'not plugged into the rack');
  await letGo(page);
  await fold();
  await app.undo();

  // Left alone, the page does nothing: no cable is worked out again and again.
  await rest();
  const { hung } = await hand.report();
  await page.waitForTimeout(3000);
  assert.equal((await hand.report()).hung, hung, 'cables are still being worked out at rest');
});

scenario('desk cables, from the rack to the device', startEarlierServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' }),
    { app, hand, raise, fold, rackJacks } = await rackAndDevice(server, page),
    from = await hand.settled(rackJacks[1]!.thing, rackJacks[1]!.port);
  await hand.takeCable();
  await hand.click(from.at);
  await hand.until(async () => {
    const line = await hand.cableInHand();
    return line && endsAt(line, from.world);
  }, 'no cable from the jack of the rack');
  await hand.click((await raise()).at);
  await hand.emptied();
  const { thing, port } = from,
    rackEnd = (): Promise<World> => hand.settled(thing, port).then(({ world }) => world);
  await hand.until(async () => hand.cableAt(await rackEnd()), 'not plugged into the rack');
  await letGo(page, async () => {
    // It is tagged like a cable of the rack, in one step.
    await page.keyboard.press('s');
    await page.getByRole('textbox', { name: 'Tag' }).fill('Gate');
    await page.keyboard.press('Enter');
    await app.saved(/^Tagged 1 cable Gate/);
    const tag = page.getByRole('button', { name: 'Remove Gate' });
    await tag.waitFor();
    await page.keyboard.press('Escape');
    await app.undo();
    await tag.waitFor({ state: 'hidden' });
  });
  await fold();
  await app.undo();
});

scenario('desk cables, pulled off by the plug', startEarlierServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' }),
    { app, hand, raise, rackJacks } = await rackAndDevice(server, page),
    { thing, port } = rackJacks[0]!;
  await hand.takeCable();
  await hand.click((await raise()).at);
  await hand.click((await hand.settled(thing, port)).at);
  await hand.emptied();
  await letGo(page);
  await page.keyboard.press('v');
  await app.see2D();
  // The picture of 3D lies over the board until the change of view is through, which software takes long to draw.
  await page.locator('.rack3d-layer--shown').waitFor({ state: 'detached' });

  const wire = page.locator('[data-desk-cables] [data-connection-id]'),
    held = page.locator('.rack2d-held-cable');
  /** In the hand it is nowhere else. */
  const pull = async () => {
    await page.locator('[data-desk-cables] [data-plug]').last().click({ force: true });
    await page.getByTestId('rack2d').getByRole('button', { name: 'at the end' }).click();
    await held.waitFor();
    await wire.waitFor({ state: 'detached' });
  };
  await wire.waitFor();
  await pull();
  await page.keyboard.press('Escape');
  await held.waitFor({ state: 'detached' });
  await wire.waitFor();
  // Let go of the cable that is still chosen.
  await page.keyboard.press('Escape');
  await page.getByTestId('rack2d').getByTestId('cable-menu').waitFor({ state: 'detached' });
  await pull();
  await page.keyboard.press('Backspace');
  await held.waitFor({ state: 'detached' });
  await app.saved(/^(Removed|Unplugged|Deleted)/);
  assert.equal(await wire.count(), 0);
});
