// Patching between the rack and a device on the desk, in 3D, with the built program: `make build VITE_TEST_HOOKS=1`.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { studio } from './app.ts';
import { startEarlierServer } from './builtServer.ts';
import { scenario } from './scenario.ts';

/** A cable leaves its jack through a plug, so its line starts this close to it at most. */
const PLUG_MM = 40;
/**
 * A runner draws 3D in software, at a frame or so a second, and a back or a cable takes many frames to come to rest: this
 * much for one of those to happen, far more than it needs, so that only something that never happens fails.
 */
const HAPPENS_MS = 240_000;

type World = readonly number[];
/** What the test build of the app answers, as far as this asks. */
type Studio = {
  /** Nothing is being saved and nothing in the picture is still moving. */
  atRest: boolean;
  /** No back of a device is coming up or going down. */
  backsStill: boolean;
  hand: { kind: string };
  jacks(): { key: string; at: { x: number; y: number } | null; world: World }[];
  lines(): { id: string | null; ends: [World, World] }[];
  /** How many times a cable has been worked out so far. */
  hung(): number;
};
const apart = (a: World, b: World) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

const report = (page: Page) =>
  page.evaluate(() => {
    const { jacks, lines, hand, atRest, backsStill } = (
      window as unknown as { __stellwerkTest: { studio(): Studio } }
    ).__stellwerkTest.studio();
    return { jacks: jacks(), lines: lines(), holding: hand.kind === 'cable', atRest, backsStill };
  });

async function until<Result>(
  page: Page,
  read: () => Promise<Result | null | undefined | false>,
  what: string | (() => string),
) {
  const end = Date.now() + HAPPENS_MS;
  for (;;) {
    const found = await read();
    if (found) return found;
    if (Date.now() >= end) assert.fail(typeof what === 'string' ? what : what());
    await page.waitForTimeout(200);
  }
}

scenario('cables between rack and desk', startEarlierServer, async (server, newProfile) => {
  const { page } = await newProfile({ view: '2D' }),
    app = studio(page);
  await page.goto(server.url);
  await app.see2D();
  await app.putOnDesk('BeatStep Pro');
  await page.keyboard.press('v');
  await app.seeIn3D();
  // How 3D opens depends on whether it was built before the device came: ask for the whole desk, as one does by the key
  // that goes from the desk to the rack and back.
  await page.keyboard.press('0');
  await page.keyboard.press('0');

  /** A free jack of the rack or of the device, as it is now. */
  const jacks = async () => {
    const { jacks: all } = await report(page);
    const named = all.map(jack => {
      const [thing, port] = jack.key.split('\u0000') as [string, string];
      return { ...jack, thing, port };
    });
    return named.length ? named : null;
  };
  const first = await until(page, jacks, 'no jacks'),
    rackThings = new Set(['pam', 'metro', 'maths']);
  const rackJacks = first.filter(jack => rackThings.has(jack.thing) && jack.at);
  // The device's own jacks: not of a module of the rack, and not the speakers'.
  const device = await until(
    page,
    async () => {
      const found = (await jacks())?.filter(jack => /^(cv|gate|clock|drum)/i.test(jack.port) && jack.thing.length > 20);
      return found?.length ? found : null;
    },
    'no device jacks',
  );
  const { thing, port } = device[0]!;
  await until(
    page,
    async () =>
      (await jacks())?.every(jack => jack.thing !== thing || (jack.at && jack.at.x < page.viewportSize()!.width - 20)),
    'the whole device is not in view',
  );
  const jackNow = async (owner: string, port: string) =>
    (await jacks())?.find(j => j.thing === owner && j.port === port);
  /**
   * A jack in sight once the backs are still, as far as `is` says it has got: where it is seen and where it stands are
   * only worth clicking and comparing then.
   */
  const settled = (
    owner: string,
    name: string,
    what: string | (() => string),
    is: (world: World) => boolean = () => true,
  ) =>
    until(
      page,
      async () => {
        const jack = (await report(page)).backsStill && (await jackNow(owner, name));
        return jack && jack.at && is(jack.world) ? jack : null;
      },
      what,
    );
  /**
   * Where the jack of the device rests, and where it is seen, once nothing at all moves. Only for an empty hand: a
   * cable in it swings for minutes where 3D is drawn slowly.
   */
  const atRest = () =>
    until(
      page,
      async () => (await report(page)).atRest && (await settled(thing, port, 'the jack of the device is not in sight')),
      'the desk does not come to rest',
    );
  let resting = await atRest();
  const inHand = async () => (await report(page)).lines.find(line => line.id === null);
  const plugged = async (end: World) =>
    (await report(page)).lines.find(line => line.id !== null && line.ends.some(at => apart(at, end) < PLUG_MM));

  /** Points at the device until its back stands, and says where the jack is then. */
  const raise = async (order: string) => {
    // Where it is seen now, with the cable in the hand: the view may have moved since the desk was at rest.
    const aimed = (await settled(thing, port, `${order}: the jack of the device is not in sight`)).at!;
    await page.mouse.move(aimed.x, aimed.y + 24, { steps: 6 });
    let last = 'never looked at';
    return settled(
      thing,
      port,
      () => `${order}: the back did not rise; pointed below ${aimed.x.toFixed()},${aimed.y.toFixed()}, ${last}`,
      world => {
        last = `the jack has moved ${apart(world, resting.world).toFixed(1)} mm`;
        return apart(world, resting.world) > 10;
      },
    ).catch(async (error: Error) => {
      const { jacks: all, atRest, backsStill } = await report(page),
        seen = all.find(jack => jack.key === `${thing}\u0000${port}`)?.at;
      error.message += `; now seen at ${seen ? `${seen.x.toFixed()},${seen.y.toFixed()}` : 'no place in sight'}, at rest ${atRest}, backs still ${backsStill}`;
      throw error;
    });
  };
  let rose = 0;
  /** Looks away, so that the back folds down again. */
  const fold = async () => {
    await page.mouse.move(20, 300, { steps: 6 });
    let off = Infinity,
      seen = '';
    await until(
      page,
      async () => {
        const now = await report(page);
        seen = `at rest ${now.atRest}, ${await page.evaluate(() => {
          const { hand, selection, part, sheet, menuCableId } = (
            window as unknown as { __stellwerkTest: { studio(): Record<string, unknown> } }
          ).__stellwerkTest.studio();
          return JSON.stringify({ hand, selection, part, sheet, menuCableId });
        })}, cable menus ${await page.getByTestId('cable-menu').count()}`;
        return (off = apart((await jackNow(thing, port))!.world, resting.world)) < 1;
      },
      () =>
        `the back did not fold: the jack is ${off.toFixed(1)} mm from where it rested, ${seen}; raised it was ${rose.toFixed(1)} mm from there`,
    );
  };

  for (const order of ['device first', 'rack first'] as const) {
    const chosen = rackJacks[order === 'device first' ? 0 : 1]!,
      /** Read anew each time: the desk may have moved since the first look. */
      rackJack = () => settled(chosen.thing, chosen.port, `${order}: the jack of the rack is not in sight`);
    resting = await atRest();
    let rack = await rackJack();
    await page.keyboard.press('c');
    // The picture learns of the cable a moment after the key: only then does a click or the pointer mean it.
    await until(page, async () => (await report(page)).holding, `${order}: no cable in the hand`);
    if (order === 'rack first') {
      await page.mouse.click(rack.at!.x, rack.at!.y);
      await until(
        page,
        async () => (await inHand())?.ends.some(at => apart(at, rack.world) < PLUG_MM),
        `${order}: no cable from the jack of the rack`,
      );
    }
    const risen = await raise(order);
    rose = apart(risen.world, resting.world);
    await page.mouse.click(risen.at!.x, risen.at!.y);
    rack = await rackJack();
    if (order === 'device first') {
      // The cable runs from the jack one clicked to the pointer.
      await page.mouse.move(rack.at!.x, rack.at!.y, { steps: 8 });
      const carried = await until(
        page,
        async () => {
          const line = await inHand(),
            back = await jackNow(thing, port);
          return line && line.ends.some(at => apart(at, back!.world) < PLUG_MM) ? line : null;
        },
        `${order}: no cable from the jack to the pointer`,
      );
      assert.ok(apart(carried.ends[0], carried.ends[1]) > PLUG_MM, `${order}: the cable has no length`);
      await page.mouse.click(rack.at!.x, rack.at!.y);
    }
    await until(page, async () => !(await report(page)).holding, `${order}: still in the hand`);
    await until(page, () => plugged(rack.world), `${order}: not plugged into the rack`);
    // The cable just plugged in becomes the chosen one once it is saved, and holds its back up until it is not.
    const unplug = page.getByRole('button', { name: 'at the end' });
    await unplug.waitFor();
    if (order === 'rack first') {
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
    }
    await page.keyboard.press('Escape');
    await unplug.waitFor({ state: 'hidden' });
    await fold();
    await until(page, () => plugged(resting.world), `${order}: the end did not fold with its jack`);
    await app.undo();
  }

  // Left alone, the page does nothing: no cable is worked out again and again.
  await atRest();
  const hung = () =>
    page.evaluate(() =>
      (window as unknown as { __stellwerkTest: { studio(): Studio } }).__stellwerkTest.studio().hung(),
    );
  const rested = await hung();
  await page.waitForTimeout(3000);
  assert.equal(await hung(), rested, 'cables are still being worked out at rest');
});
